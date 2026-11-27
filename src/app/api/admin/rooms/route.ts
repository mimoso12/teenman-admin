import {
  adminClient,
  auditedAction,
  body,
  endpoint,
  HttpError,
  uuid,
} from "@/lib/server";
import { pageNumber } from "@/lib/policy";
export async function GET(req: Request) {
  return endpoint(req, async () => {
    const page = pageNumber(new URL(req.url).searchParams.get("page"));
    if (!page) throw new HttpError(400, "Página inválida.");
    const { data, error, count } = await adminClient()
      .from("rooms")
      .select("id,name,created_by,created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id")
      .range((page - 1) * 50, page * 50 - 1);
    if (error) throw error;
    return {
      items: data,
      total: count,
      page,
      pageSize: 50,
      updatedAt: new Date().toISOString(),
    };
  });
}
export async function DELETE(req: Request) {
  return endpoint(req, async (user) => {
    const { id } = await body(req);
    if (!uuid(id)) throw new HttpError(400, "Sala inválida.");
    return auditedAction(user, "room.close", id);
  });
}
