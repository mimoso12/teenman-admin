import { adminClient, endpoint } from "@/lib/server";
export async function GET(req: Request) {
  return endpoint(req, async () => {
    const { data, error } = await adminClient().rpc("admin_growth_metrics");
    if (error) throw error;
    return data;
  });
}
