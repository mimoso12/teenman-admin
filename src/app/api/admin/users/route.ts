import { adminClient, body, endpoint, HttpError } from '@/lib/server';
export async function GET(req: Request) {
  return endpoint(req, async () => {
    const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0,80);
    if (q && !/^[\p{L}\p{N}_ .-]+$/u.test(q)) throw new HttpError(400, 'Use letras, números, espaços, ponto, hífen ou sublinhado na busca.');
    let query = adminClient().from('profiles').select('id,name:display_name,username,is_banned,is_verified').order('username').limit(100);
    if (q) query = query.or(`display_name.ilike.%${q}%,username.ilike.%${q}%`);
    const { data, error } = await query;
    if (error) throw error;
    return data;
  });
}
export async function PATCH(req: Request) {
  return endpoint(req, async () => {
    const { id, field, value } = await body(req);
    if (typeof id !== 'string' || !['is_banned','is_verified'].includes(field) || typeof value !== 'boolean') throw new HttpError(400, 'Alteração inválida.');
    const { data, error } = await adminClient().from('profiles').update({ [field]: value }).eq('id',id).select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new HttpError(404,'Usuário não encontrado.');
    return { ok: true };
  });
}
