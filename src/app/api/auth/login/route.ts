import { cookies } from "next/headers";
import {
  authClient,
  body,
  checkOrigin,
  cookieOptions,
  failure,
  HttpError,
} from "@/lib/server";
import { isFounder } from "@/lib/policy";
export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const client = authClient();
    const { email, password } = await body(req);
    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      password.length > 1024
    )
      throw new HttpError(400, "Informe e-mail e senha.");
    if (
      !isFounder(
        email,
        process.env.ADMIN_EMAIL,
        process.env.NEXT_PUBLIC_ADMIN_EMAIL,
      )
    )
      throw new HttpError(403, "Acesso exclusivo ao fundador.");
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (
      error ||
      !data.session ||
      !isFounder(
        data.user?.email,
        process.env.ADMIN_EMAIL,
        process.env.NEXT_PUBLIC_ADMIN_EMAIL,
      )
    )
      throw new HttpError(401, "E-mail ou senha inválidos.");
    (await cookies()).set("teenman-access", data.session.access_token, {
      ...cookieOptions,
      maxAge: data.session.expires_in,
    });
    return Response.json({ ok: true });
  } catch (e) {
    (await cookies()).delete("teenman-access");
    return failure(e);
  }
}
