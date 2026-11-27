import {
  adminClient,
  auditedAction,
  body,
  endpoint,
  HttpError,
  uuid,
} from "@/lib/server";
import { pageNumber, searchTerm } from "@/lib/policy";
export async function GET(req: Request) {
  return endpoint(req, async () => {
    const params = new URL(req.url).searchParams;
    const q = searchTerm(params.get("q") ?? "");
    const page = pageNumber(params.get("page"));
    if (!page || (q && !/^[\p{L}\p{N}_ .-]+$/u.test(q)))
      throw new HttpError(
        400,
        "Busca inválida. Use letras, números, espaços, ponto, hífen ou sublinhado.",
      );
    let query = adminClient()
      .from("profiles")
      .select(
        "id,name:display_name,username,avatar_url,created_at,is_banned,is_verified",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .order("id")
      .range((page - 1) * 50, page * 50 - 1);
    if (q) {
      const pattern = q.replaceAll("_", "\\_");
      query = query.or(
        `display_name.ilike.%${pattern}%,username.ilike.%${pattern}%`,
      );
    }
    const { data, error, count } = await query;
    if (error) throw error;
    return { items: data, total: count, page, pageSize: 50 };
  });
}
export async function PATCH(req: Request) {
  return endpoint(req, async (user) => {
    const { id, field, value } = await body(req);
    if (
      !uuid(id) ||
      !["is_banned", "is_verified"].includes(field) ||
      typeof value !== "boolean"
    )
      throw new HttpError(400, "Alteração inválida.");
    return auditedAction(user, `user.${field}`, id, { value });
  });
}
