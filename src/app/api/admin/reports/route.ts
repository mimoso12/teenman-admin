import { adminClient, body, endpoint, HttpError } from '@/lib/server';
export async function GET(req: Request) {
  return endpoint(req, async () => {
    const db = adminClient();
    const { data, error } = await db.from('reports').select('id,reason,target_type,target_id,status,created_at').eq('status','pending').order('created_at',{ascending:false}).limit(100);
    if (error) throw error;
    return Promise.all((data ?? []).map(async report => {
      const table = {post:'posts',room:'rooms',user:'profiles'}[report.target_type as string];
      if (!table) return {...report, preview:'Tipo de denúncia não suportado.',author_id:null};
      const columns = table === 'posts' ? 'content,author_id' : table === 'rooms' ? 'name,created_by' : 'id,name:display_name,username';
      const result = await db.from(table).select(columns).eq('id',report.target_id).maybeSingle();
      if (result.error) throw result.error;
      const target = result.data as unknown as Record<string,string> | null;
      return {...report, preview: target?.content ?? target?.name ?? target?.username ?? 'Conteúdo removido ou indisponível.', author_id: target?.author_id ?? target?.created_by ?? target?.id ?? null};
    }));
  });
}
export async function POST(req: Request) {
  return endpoint(req, async () => {
    const { id, action } = await body(req);
    if (typeof id !== 'string' || !['delete','ban','dismiss'].includes(action)) throw new HttpError(400,'Ação inválida.');
    const { data, error } = await adminClient().rpc('moderate_report', { p_report_id:id, p_action:action });
    if (error) throw error;
    return { ok:true, result:data };
  });
}
