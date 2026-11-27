import { endpoint } from "@/lib/server";
export async function GET(req: Request) {
  return endpoint(req, async (user) => ({ email: user.email }));
}
