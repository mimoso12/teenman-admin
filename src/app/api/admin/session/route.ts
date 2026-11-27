import { endpoint, requireFounder } from '@/lib/server';
export async function GET(req: Request) { return endpoint(req, async () => ({ email: (await requireFounder()).email })); }
