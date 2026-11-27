import "server-only";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { isFounder } from "./policy";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function founderEmail() {
  const email = process.env.ADMIN_EMAIL;
  if (!email || email !== process.env.NEXT_PUBLIC_ADMIN_EMAIL)
    throw new HttpError(
      503,
      "ADMIN_EMAIL e NEXT_PUBLIC_ADMIN_EMAIL devem estar configurados e ser idênticos.",
    );
  return email;
}
export function authClient() {
  founderEmail();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || !process.env.ADMIN_EMAIL)
    throw new HttpError(
      503,
      "Configure as variáveis do Supabase e ADMIN_EMAIL no servidor.",
    );
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export function adminClient() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    throw new HttpError(503, "Chave administrativa não configurada.");
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
};
export async function requireFounder() {
  const token = (await cookies()).get("teenman-access")?.value;
  if (!token) throw new HttpError(401, "Entre com a conta do fundador.");
  const {
    data: { user },
    error,
  } = await authClient().auth.getUser(token);
  if (error || !user)
    throw new HttpError(401, "Sessão expirada. Entre novamente.");
  if (
    !isFounder(
      user.email,
      process.env.ADMIN_EMAIL,
      process.env.NEXT_PUBLIC_ADMIN_EMAIL,
    )
  )
    throw new HttpError(403, "Acesso exclusivo ao fundador.");
  return user;
}
export function checkOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin)
    throw new HttpError(403, "Origem não permitida.");
}
export async function endpoint(
  req: Request,
  work: (user: { id: string; email?: string }) => Promise<unknown>,
) {
  try {
    if (req.method !== "GET") checkOrigin(req);
    const user = await requireFounder();
    return Response.json(await work(user), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
export function failure(e: unknown) {
  if (!(e instanceof HttpError))
    console.error(
      "Teenman server error:",
      e instanceof Error ? e.message : "Database operation failed",
    );
  return Response.json(
    {
      error:
        e instanceof HttpError
          ? e.message
          : "Não foi possível concluir a operação. Verifique o esquema e os logs do servidor.",
    },
    {
      status: e instanceof HttpError ? e.status : 500,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
export async function body(req: Request) {
  try {
    const text = await req.text();
    if (text.length > 8192)
      throw new HttpError(413, "Solicitação muito grande.");
    const result = JSON.parse(text);
    if (!result || typeof result !== "object" || Array.isArray(result))
      throw new Error();
    return result;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "JSON inválido.");
  }
}

export function uuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
export async function auditedAction(
  user: { id: string; email?: string },
  action: string,
  targetId: string | null,
  payload: object = {},
) {
  const { data, error } = await adminClient().rpc("admin_perform_action", {
    p_actor_id: user.id,
    p_actor_email: user.email!,
    p_action: action,
    p_target_id: targetId,
    p_payload: payload,
  });
  if (error) {
    if (error.code === "P0002")
      throw new HttpError(404, "Registro não encontrado. Atualize os dados.");
    if (error.code === "P0001")
      throw new HttpError(
        409,
        "O registro mudou ou a operação não é mais válida. Atualize os dados.",
      );
    throw error;
  }
  return data;
}
