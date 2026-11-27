-- Executar após as migrações schema, social, profile-evolution e moderation do Teenman.
begin;
alter table public.profiles add column if not exists is_verified boolean not null default false;
grant select(is_verified) on public.profiles to anon, authenticated;
grant all on public.profiles to service_role;
-- Protege o selo mesmo em instalações antigas com grant de UPDATE na tabela.
create or replace function public.teenman_protect_verification() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if TG_OP = 'INSERT' and new.is_verified then raise exception 'Selo restrito à administração'; end if;
    if TG_OP = 'UPDATE' and new.is_verified is distinct from old.is_verified then raise exception 'Selo restrito à administração'; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.teenman_protect_verification() from public, anon, authenticated;
drop trigger if exists teenman_protect_verification on public.profiles;
create trigger teenman_protect_verification before insert or update on public.profiles for each row execute function public.teenman_protect_verification();
alter table public.reports drop constraint if exists reports_status_check;
alter table public.reports add constraint reports_status_check check(status in ('pending','reviewed','resolved','dismissed'));
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check check(target_type in ('post','room','user'));
drop policy if exists reports_verified_insert on public.reports;
create policy reports_verified_insert on public.reports for insert to authenticated with check (
  (select auth.uid()) = reporter_id and (
    (target_type = 'post' and exists(select 1 from public.posts p where p.id = target_id))
    or (target_type = 'room' and exists(select 1 from public.rooms r where r.id = target_id))
    or (target_type = 'user' and exists(select 1 from public.profiles p where p.id = target_id))
  )
);
-- O tipo do ID da denúncia é convertido para text para suportar UUID ou bigint.
create or replace function public.moderate_report(p_report_id text, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.reports%rowtype;
  target_author_id text;
  affected integer;
begin
  if p_action not in ('delete', 'ban', 'dismiss') then
    raise exception 'Ação inválida';
  end if;
  select * into r from public.reports where id::text = p_report_id for update;
  if not found then raise exception 'Denúncia não encontrada'; end if;
  if r.status <> 'pending' then raise exception 'Denúncia já processada'; end if;
  if p_action = 'delete' then
    if r.target_type = 'post' then
      delete from public.posts where id::text = r.target_id::text;
    elsif r.target_type = 'room' then
      delete from public.rooms where id::text = r.target_id::text;
    else
      raise exception 'Use banimento para denúncias de usuário';
    end if;
  elsif p_action = 'ban' then
    if r.target_type = 'post' then
      select author_id::text into target_author_id from public.posts where id::text = r.target_id::text for update;
    elsif r.target_type = 'room' then
      select created_by::text into target_author_id from public.rooms where id::text = r.target_id::text for update;
    elsif r.target_type = 'user' then
      target_author_id := r.target_id::text;
    else
      raise exception 'Tipo de denúncia inválido';
    end if;
    if target_author_id is null then raise exception 'Autor não encontrado'; end if;
    update public.profiles set is_banned = true where id::text = target_author_id;
    get diagnostics affected = row_count;
    if affected <> 1 then raise exception 'Perfil não encontrado'; end if;
  end if;
  update public.reports set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end where id::text = p_report_id;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Denúncia removida por cascata: revise as foreign keys'; end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.moderate_report(text,text) from public, anon, authenticated;
grant execute on function public.moderate_report(text,text) to service_role;
notify pgrst, 'reload schema';
commit;
