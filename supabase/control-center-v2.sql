-- Aplicar após moderation.sql deste painel e notifications.sql/post-media.sql do Teenman.
-- Todas as mudanças são transacionais. Nenhuma credencial é gravada aqui.
begin;

create table if not exists public.admin_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  actor_email text not null,
  action text not null,
  target_type text not null,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  request_id uuid unique,
  created_at timestamptz not null default now()
);
alter table public.admin_logs enable row level security;
revoke all on public.admin_logs from public, anon, authenticated, service_role;
grant select, insert on public.admin_logs to service_role;
create index if not exists admin_logs_timeline on public.admin_logs(created_at desc, id);
create index if not exists admin_profiles_created_at on public.profiles(created_at);
create index if not exists admin_reports_status_date on public.reports(status, created_at desc);

-- Preserve autoria e conteúdo para o histórico e a contagem de reincidência.
alter table public.reports add column if not exists subject_user_id uuid;
alter table public.reports add column if not exists target_snapshot jsonb not null default '{}'::jsonb;
create index if not exists admin_reports_subject on public.reports(subject_user_id);
create or replace function public.admin_capture_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target jsonb; subject uuid;
begin
  if new.target_type = 'post' then
    select jsonb_build_object('preview', p.content, 'media_url', p.media_url, 'media_type', p.media_type), p.author_id
      into target, subject from public.posts p where p.id = new.target_id;
  elsif new.target_type = 'room' then
    select jsonb_build_object('preview', r.name), r.created_by into target, subject from public.rooms r where r.id = new.target_id;
  elsif new.target_type = 'user' then
    select jsonb_build_object('preview', p.display_name), p.id into target, subject from public.profiles p where p.id = new.target_id;
  end if;
  new.subject_user_id := subject;
  new.target_snapshot := coalesce(target, '{}'::jsonb);
  return new;
end;
$$;
revoke all on function public.admin_capture_report() from public, anon, authenticated;
drop trigger if exists admin_capture_report on public.reports;
create trigger admin_capture_report before insert on public.reports for each row execute function public.admin_capture_report();
update public.reports r set subject_user_id = p.author_id,
  target_snapshot = jsonb_build_object('preview',p.content,'media_url',p.media_url,'media_type',p.media_type)
  from public.posts p where r.target_type = 'post' and r.target_id = p.id and r.subject_user_id is null;
update public.reports r set subject_user_id = s.created_by, target_snapshot = jsonb_build_object('preview',s.name)
  from public.rooms s where r.target_type = 'room' and r.target_id = s.id and r.subject_user_id is null;
update public.reports r set subject_user_id = p.id, target_snapshot = jsonb_build_object('preview',p.display_name)
  from public.profiles p where r.target_type = 'user' and r.target_id = p.id and r.subject_user_id is null;

-- As políticas existentes de INSERT só permitem interações sociais verificadas.
-- O tipo official só é inserido pela RPC administrativa, nunca pelo usuário final.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check(type in ('like','repost','comment','follow','official'));
alter table public.notifications drop constraint if exists notifications_check;
alter table public.notifications drop constraint if exists notifications_actor_recipient_check;
alter table public.notifications add constraint notifications_actor_recipient_check check(actor_id <> user_id or type = 'official');
alter table public.notifications add column if not exists title text;
alter table public.notifications add column if not exists message text;
alter table public.notifications add column if not exists announcement_id uuid;
create unique index if not exists admin_announcement_recipient on public.notifications(announcement_id,user_id) where announcement_id is not null;
grant select on public.notifications to authenticated;
grant all on public.notifications to service_role;
drop policy if exists teenman_notifications_actor_remove on public.notifications;
create policy teenman_notifications_actor_remove on public.notifications for delete to authenticated
  using((select auth.uid()) = actor_id and type <> 'official');
-- Defesa adicional para instalações com grants/políticas antigas mais amplas.
create or replace function public.admin_protect_official_notification() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') then
    if TG_OP = 'INSERT' and new.type = 'official' then raise exception 'Aviso oficial restrito à administração' using errcode = '42501'; end if;
    if TG_OP = 'DELETE' and old.type = 'official' then raise exception 'Aviso oficial protegido' using errcode = '42501'; end if;
    if TG_OP = 'UPDATE' then
      if new.type = 'official' and old.type <> 'official' then raise exception 'Aviso oficial restrito à administração' using errcode = '42501'; end if;
      if old.type = 'official' and (to_jsonb(new) - 'is_read') is distinct from (to_jsonb(old) - 'is_read') then
        raise exception 'Somente o estado de leitura pode ser alterado' using errcode = '42501';
      end if;
    end if;
  end if;
  if TG_OP = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.admin_protect_official_notification() from public,anon,authenticated;
drop trigger if exists admin_protect_official_notification on public.notifications;
create trigger admin_protect_official_notification before insert or update or delete on public.notifications
  for each row execute function public.admin_protect_official_notification();

-- Retira a RPC antiga para não permitir moderação sem auditoria.
drop function if exists public.moderate_report(text,text);

create or replace function public.admin_perform_action(
  p_actor_id uuid, p_actor_email text, p_action text,
  p_target_id uuid default null, p_payload jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.reports%rowtype;
  target_user uuid;
  old_value boolean;
  new_value boolean;
  details jsonb := '{}'::jsonb;
  target_kind text;
  affected integer;
  request_key uuid;
  existing public.admin_logs%rowtype;
  result jsonb;
begin
  if not exists(select 1 from auth.users where id = p_actor_id and email = p_actor_email) then
    raise exception 'Ator inválido' using errcode = '42501';
  end if;
  if p_action in ('report.delete','report.ban','report.dismiss') then
    select * into r from public.reports where id = p_target_id for update;
    if not found then raise exception 'Denúncia não encontrada' using errcode = 'P0002'; end if;
    if r.status <> 'pending' then raise exception 'Denúncia já processada'; end if;
    target_user := r.subject_user_id;
    if p_action = 'report.delete' then
      if r.target_type = 'post' then
        delete from public.posts where id = r.target_id;
      elsif r.target_type = 'room' then
        delete from public.rooms where id = r.target_id;
      else raise exception 'Use banimento para denúncias de perfil';
      end if;
    elsif p_action = 'report.ban' then
      update public.profiles set is_banned = true where id = target_user;
      if not found then raise exception 'Autor não encontrado' using errcode = 'P0002'; end if;
    end if;
    update public.reports set status = case when p_action = 'report.dismiss' then 'dismissed' else 'resolved' end where id = r.id;
    if not found then raise exception 'Denúncia removida por cascata'; end if;
    target_kind := 'report';
    details := jsonb_build_object('content_type',r.target_type,'content_id',r.target_id,'subject_user_id',target_user,'reason',r.reason);
  elsif p_action = 'room.close' then
    select jsonb_build_object('name',name,'created_by',created_by) into details from public.rooms where id = p_target_id for update;
    if not found then raise exception 'Sala não encontrada' using errcode = 'P0002'; end if;
    delete from public.rooms where id = p_target_id;
    update public.reports set status = 'resolved' where target_type = 'room' and target_id = p_target_id and status = 'pending';
    get diagnostics affected = row_count;
    details := details || jsonb_build_object('reports_resolved',affected);
    target_kind := 'room';
  elsif p_action in ('user.is_banned','user.is_verified') then
    if jsonb_typeof(p_payload->'value') is distinct from 'boolean' then raise exception 'Valor booleano obrigatório'; end if;
    new_value := (p_payload->>'value')::boolean;
    select case when p_action = 'user.is_banned' then is_banned else is_verified end
      into old_value from public.profiles where id = p_target_id for update;
    if not found then raise exception 'Perfil não encontrado' using errcode = 'P0002'; end if;
    if old_value = new_value then raise exception 'Perfil já está neste estado'; end if;
    if p_action = 'user.is_banned' then update public.profiles set is_banned = new_value where id = p_target_id;
    else update public.profiles set is_verified = new_value where id = p_target_id;
    end if;
    target_kind := 'user';
    details := jsonb_build_object('previous',old_value,'value',new_value);
  elsif p_action = 'announcement.send' then
    if coalesce(length(trim(p_payload->>'title')),0) not between 1 and 100 or
       coalesce(length(trim(p_payload->>'message')),0) not between 1 and 1000 then raise exception 'Comunicado inválido'; end if;
    request_key := (p_payload->>'request_id')::uuid;
    if request_key is null then raise exception 'Identificador obrigatório'; end if;
    perform pg_advisory_xact_lock(hashtextextended(request_key::text,0));
    select * into existing from public.admin_logs where request_id = request_key;
    if found then
      if existing.actor_id <> p_actor_id or existing.details->>'title' <> trim(p_payload->>'title') or existing.details->>'message' <> trim(p_payload->>'message') then raise exception 'Identificador já usado'; end if;
      return jsonb_build_object('ok',true,'recipients',existing.details->'recipients','duplicate',true);
    end if;
    insert into public.notifications(user_id,actor_id,type,title,message,content_preview,announcement_id)
      select id,p_actor_id,'official',trim(p_payload->>'title'),trim(p_payload->>'message'),
        left(trim(p_payload->>'title') || ': ' || trim(p_payload->>'message'),240),request_key
      from public.profiles where is_banned = false;
    get diagnostics affected = row_count;
    target_kind := 'announcement';
    p_target_id := request_key;
    details := jsonb_build_object('title',trim(p_payload->>'title'),'message',trim(p_payload->>'message'),'recipients',affected);
  else raise exception 'Ação desconhecida';
  end if;
  insert into public.admin_logs(actor_id,actor_email,action,target_type,target_id,details,request_id)
    values(p_actor_id,p_actor_email,p_action,target_kind,p_target_id,details,request_key);
  result := jsonb_build_object('ok',true);
  if p_action = 'announcement.send' then result := result || jsonb_build_object('recipients',affected); end if;
  return result;
end;
$$;
revoke all on function public.admin_perform_action(uuid,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.admin_perform_action(uuid,text,text,uuid,jsonb) to service_role;

create or replace function public.admin_growth_metrics() returns jsonb
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select (now() at time zone 'America/Sao_Paulo')::date as today
  ), days as (
    select (b.today - i)::date as day from bounds b cross join generate_series(6,0,-1) i
  ), growth as (
    select d.day,
      (select count(*) from public.profiles p where p.created_at >= (d.day::timestamp at time zone 'America/Sao_Paulo')
        and p.created_at < ((d.day+1)::timestamp at time zone 'America/Sao_Paulo')) as users,
      (select count(*) from public.posts p where p.created_at >= (d.day::timestamp at time zone 'America/Sao_Paulo')
        and p.created_at < ((d.day+1)::timestamp at time zone 'America/Sao_Paulo')) as posts
    from days d
  )
  select jsonb_build_object(
    'users',(select count(*) from public.profiles),
    'newToday',(select users from growth where day = (select today from bounds)),
    'posts',(select count(*) from public.posts),
    'rooms',(select count(*) from public.rooms),
    'reports',(select count(*) from public.reports where status = 'pending'),
    'growth',(select jsonb_agg(jsonb_build_object('day',day,'users',users,'posts',posts) order by day) from growth),
    'timezone','America/Sao_Paulo','updatedAt',now()
  );
$$;
revoke all on function public.admin_growth_metrics() from public,anon,authenticated;
grant execute on function public.admin_growth_metrics() to service_role;

create or replace function public.admin_report_list(p_status text default 'pending', p_page integer default 1) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_status not in ('pending','resolved','dismissed') or p_page < 1 or p_page > 100000 then raise exception 'Filtro inválido'; end if;
  with filtered as (
    select * from public.reports where status = p_status or (p_status = 'resolved' and status = 'reviewed')
  ), page as (
    select * from filtered order by created_at desc,id limit 50 offset ((p_page - 1) * 50)
  ), enriched as (
    select r.id,r.reason,r.target_type,r.target_id,r.status,r.created_at,r.subject_user_id,
      coalesce(p.content,rm.name,u.display_name,r.target_snapshot->>'preview','Conteúdo removido ou indisponível.') as preview,
      coalesce(p.media_url,r.target_snapshot->>'media_url') as media_url,
      coalesce(p.media_type,r.target_snapshot->>'media_type') as media_type,
      (p.id is not null or rm.id is not null or u.id is not null) as target_exists,
      jsonb_build_object('id',r.subject_user_id,'name',subject.display_name,'username',subject.username,'avatar_url',subject.avatar_url,
        'is_banned',subject.is_banned,'is_verified',subject.is_verified,
        'report_count',(select count(*) from public.reports all_reports where all_reports.subject_user_id = r.subject_user_id)) as subject
    from page r
    left join public.posts p on r.target_type = 'post' and p.id = r.target_id
    left join public.rooms rm on r.target_type = 'room' and rm.id = r.target_id
    left join public.profiles u on r.target_type = 'user' and u.id = r.target_id
    left join public.profiles subject on subject.id = r.subject_user_id
  )
  select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc,e.id) from enriched e),'[]'::jsonb),
    'total',(select count(*) from filtered),'page',p_page,'pageSize',50) into result;
  return result;
end;
$$;
revoke all on function public.admin_report_list(text,integer) from public,anon,authenticated;
grant execute on function public.admin_report_list(text,integer) to service_role;

notify pgrst,'reload schema';
commit;
