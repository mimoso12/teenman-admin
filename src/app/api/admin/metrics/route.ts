import { adminClient, endpoint } from '@/lib/server';
export async function GET(req: Request) {
  return endpoint(req, async () => {
    const db = adminClient();
    const results = await Promise.all([
      db.from('profiles').select('id', { count: 'exact', head: true }),
      db.from('posts').select('id', { count: 'exact', head: true }),
      db.from('rooms').select('id', { count: 'exact', head: true }),
      db.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    ]);
    results.forEach(r => { if (r.error) throw r.error; });
    return Object.fromEntries(['users','posts','rooms','reports'].map((key,i) => [key, results[i].count ?? 0]));
  });
}
