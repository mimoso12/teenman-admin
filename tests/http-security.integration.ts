import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

// Servidor Auth isolado para testar as rotas reais, sem conta ou banco de produção.
test(
  "páginas e APIs validam identidade no Auth antes de acessar dados privilegiados",
  { timeout: 120000 },
  async () => {
    let privilegedCalls = 0;
    let authCalls = 0;
    const auth = createServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/auth/v1/user") {
        authCalls++;
        const token = req.headers.authorization;
        if (
          !["Bearer founder-fixture", "Bearer other-fixture"].includes(
            token ?? "",
          )
        ) {
          res.writeHead(401);
          res.end(JSON.stringify({ message: "Invalid token" }));
          return;
        }
        res.end(
          JSON.stringify({
            id: "00000000-0000-4000-8000-000000000001",
            email:
              token === "Bearer founder-fixture"
                ? "founder@teenman.test"
                : "other@teenman.test",
            aud: "authenticated",
            role: "authenticated",
            app_metadata: {},
            user_metadata: {},
            created_at: new Date().toISOString(),
          }),
        );
      } else {
        privilegedCalls++;
        res.writeHead(500);
        res.end(
          JSON.stringify({
            error: "Nenhuma consulta privilegiada deve acontecer neste teste.",
          }),
        );
      }
    });
    auth.listen(0, "127.0.0.1");
    await once(auth, "listening");
    const authAddress = auth.address();
    if (!authAddress || typeof authAddress === "string")
      throw new Error("Auth indisponível");
    const portFinder = createServer();
    portFinder.listen(0, "127.0.0.1");
    await once(portFinder, "listening");
    const address = portFinder.address();
    if (!address || typeof address === "string")
      throw new Error("Porta indisponível");
    const port = address.port;
    await new Promise<void>((resolve) => portFinder.close(() => resolve()));
    let output = "";
    const child = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "dev",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      {
        env: {
          ...process.env,
          ADMIN_EMAIL: "founder@teenman.test",
          NEXT_PUBLIC_ADMIN_EMAIL: "founder@teenman.test",
          NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${authAddress.port}`,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
          SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
          NEXT_TELEMETRY_DISABLED: "1",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    child.stdout.on("data", (data) => {
      output += data.toString();
    });
    child.stderr.on("data", (data) => {
      output += data.toString();
    });
    const base = `http://127.0.0.1:${port}`;
    try {
      let ready = false;
      for (let i = 0; i < 100; i++) {
        if (child.exitCode !== null) throw new Error(output);
        if (output.includes("Ready in")) {
          ready = true;
          break;
        }
        await delay(300);
      }
      assert.ok(ready, output);
      const routes = [
        ["GET", "metrics"],
        ["GET", "reports"],
        ["POST", "moderate"],
        ["GET", "rooms"],
        ["DELETE", "rooms"],
        ["GET", "users"],
        ["PATCH", "users"],
        ["GET", "logs"],
        ["POST", "announcements"],
        ["GET", "session"],
      ];
      for (const [method, path] of routes) {
        for (const [token, expected] of [
          [null, 401],
          ["other-fixture", 403],
          ["invalid-fixture", 401],
        ] as const) {
          const response = await fetch(`${base}/api/admin/${path}`, {
            method,
            headers: token ? { cookie: `teenman-access=${token}` } : {},
          });
          assert.equal(
            response.status,
            expected,
            `${method} ${path} (${token})`,
          );
          assert.equal(response.headers.get("cache-control"), "no-store");
        }
      }
      for (const module of [
        "overview",
        "reports",
        "rooms",
        "users",
        "communications",
      ]) {
        const response = await fetch(`${base}/?module=${module}`, {
          headers: { cookie: "teenman-access=other-fixture" },
          redirect: "manual",
        });
        assert.equal(response.status, 307, module);
        assert.equal(response.headers.get("location"), "/login");
        const allowed = await fetch(`${base}/?module=${module}`, {
          headers: { cookie: "teenman-access=founder-fixture" },
          redirect: "manual",
        });
        assert.equal(allowed.status, 200, `Fundador: ${module}`);
        const html = await allowed.text();
        assert.ok(
          html.includes("Módulos administrativos"),
          `Navegação: ${module}`,
        );
      }
      const session = await fetch(`${base}/api/admin/session`, {
        headers: { cookie: "teenman-access=founder-fixture" },
      });
      assert.equal(session.status, 200);
      assert.equal((await session.json()).email, "founder@teenman.test");
      const wrongLogin = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "other@teenman.test",
          password: "irrelevant-fixture",
        }),
      });
      assert.equal(wrongLogin.status, 403);
      const cross = await fetch(`${base}/api/admin/moderate`, {
        method: "POST",
        headers: {
          origin: "https://untrusted.test",
          cookie: "teenman-access=founder-fixture",
        },
      });
      assert.equal(cross.status, 403);
      assert.ok(
        authCalls >= 26,
        "A identidade deve ser consultada no Auth por requisição.",
      );
      assert.equal(
        privilegedCalls,
        0,
        "Conta não autorizada não pode chegar ao banco ou à service role.",
      );
    } finally {
      child.kill();
      await new Promise<void>((resolve) => auth.close(() => resolve()));
    }
  },
);
