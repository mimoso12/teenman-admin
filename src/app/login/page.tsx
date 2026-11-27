"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function Login() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      if (
        !process.env.NEXT_PUBLIC_ADMIN_EMAIL ||
        form.get("email") !== process.env.NEXT_PUBLIC_ADMIN_EMAIL
      )
        throw new Error(
          "Acesso exclusivo ao fundador. Confira a configuração de NEXT_PUBLIC_ADMIN_EMAIL.",
        );
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password"),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      router.replace("/");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-shell">
      <div className="login-card border border-zinc-800">
        <div className="brand-mark">
          t<span>m</span>
        </div>
        <p className="eyebrow">TEENMAN / ADMIN</p>
        <h1>
          Controle nas
          <br />
          suas mãos.
        </h1>
        <p className="muted">
          Central de administração e moderação.
          <br />
          Acesso exclusivo ao fundador.
        </p>
        <form onSubmit={submit}>
          <label htmlFor="email">E-mail do fundador</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            placeholder="voce@teenman.com"
          />
          <label htmlFor="password">Senha</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            placeholder="Digite sua senha"
          />
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "Validando acesso…" : "Entrar no Control Center"}
          </button>
        </form>
        <p className="login-foot">ACESSO RESTRITO · SUPABASE AUTH</p>
      </div>
    </main>
  );
}
