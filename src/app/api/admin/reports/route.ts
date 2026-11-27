import { adminClient, endpoint, HttpError } from "@/lib/server";
import { pageNumber, reportStatuses } from "@/lib/policy";
export async function GET(req: Request) {
  return endpoint(req, async () => {
    const params = new URL(req.url).searchParams;
    const status = params.get("status") ?? "pending";
    const page = pageNumber(params.get("page"));
    if (
      !reportStatuses.includes(status as (typeof reportStatuses)[number]) ||
      !page
    )
      throw new HttpError(400, "Filtro inválido.");
    const { data, error } = await adminClient().rpc("admin_report_list", {
      p_status: status,
      p_page: page,
    });
    if (error) throw error;
    return data;
  });
}
