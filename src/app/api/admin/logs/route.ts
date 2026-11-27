import { adminClient, endpoint, HttpError } from "@/lib/server";
import { pageNumber } from "@/lib/policy";
export async function GET(req: Request) {
  return endpoint(req, async () => {
    const page = pageNumber(new URL(req.url).searchParams.get("page"));
    if (!page) throw new HttpError(400, "Página inválida.");
    const { data, error, count } = await adminClient()
      .from("admin_logs")
      .select(
        "id,actor_email,action,target_type,target_id,details,created_at",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .order("id")
      .range((page - 1) * 50, page * 50 - 1);
    if (error) throw error;
    return { items: data, total: count, page, pageSize: 50 };
  });
}
