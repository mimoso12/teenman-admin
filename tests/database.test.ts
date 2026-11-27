import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const founder = "00000000-0000-4000-8000-000000000001";
const author = "00000000-0000-4000-8000-000000000002";
const banned = "00000000-0000-4000-8000-000000000003";
const post = "10000000-0000-4000-8000-000000000001";
const room = "20000000-0000-4000-8000-000000000001";
const report = "30000000-0000-4000-8000-000000000001";
const request = "40000000-0000-4000-8000-000000000001";

test("migrações e transações administrativas em PostgreSQL local", async (t) => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key, email text not null);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema public,auth to anon,authenticated,service_role;
      create table public.profiles(id uuid primary key references auth.users, display_name text, username text, avatar_url text, created_at timestamptz default now(), is_banned boolean not null default false);
      create table public.posts(id uuid primary key, author_id uuid references auth.users, content text, media_url text, media_type text, created_at timestamptz default now());
      create table public.rooms(id uuid primary key, name text, created_by uuid references auth.users, created_at timestamptz default now());
      create table public.reports(id uuid primary key, reporter_id uuid references auth.users, target_type text constraint reports_target_type_check check(target_type in ('post','room')), target_id uuid, reason text, status text default 'pending' constraint reports_status_check check(status in ('pending','reviewed','dismissed')), created_at timestamptz default now());
      alter table public.reports enable row level security;
      create table public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users,actor_id uuid references auth.users,type text check(type in ('like','repost','comment','follow')),post_id uuid,content_preview text default '',is_read boolean default false,created_at timestamptz default now(),check(actor_id<>user_id));
      alter table public.notifications enable row level security;
      grant insert(user_id,actor_id,type,content_preview) on public.notifications to authenticated;
      create policy social_insert on public.notifications for insert to authenticated with check(type in ('like','repost','comment','follow'));
      create policy own_read on public.notifications for select to authenticated using(auth.uid()=user_id);
    `);
    await db.exec(await readFile("supabase/moderation.sql", "utf8"));
    const migration = await readFile("supabase/control-center-v2.sql", "utf8");
    await db.exec(migration);
    await db.exec(migration);
    async function seed() {
      await db.exec(`truncate public.admin_logs,public.notifications,public.reports,public.rooms,public.posts,public.profiles,auth.users cascade;
        insert into auth.users values('${founder}','founder@teenman.com'),('${author}','author@teenman.com'),('${banned}','banned@teenman.com');
        insert into public.profiles(id,display_name,username,is_banned) values('${founder}','Fundador','founder',false),('${author}','Autor','author',false),('${banned}','Banido','banned',true);
        insert into public.posts(id,author_id,content,media_url,media_type) values('${post}','${author}','Conteúdo real','https://example.com/image.png','image');
        insert into public.rooms(id,name,created_by) values('${room}','Sala real','${author}');
        insert into public.reports(id,reporter_id,target_type,target_id,reason) values('${report}','${founder}','post','${post}','Motivo real');`);
    }
    async function action(
      name: string,
      target: string | null,
      payload: object = {},
    ) {
      const result = await db.query<{
        result: { ok: boolean; recipients?: number; duplicate?: boolean };
      }>(
        "select public.admin_perform_action($1,$2,$3,$4,$5::jsonb) as result",
        [founder, "founder@teenman.com", name, target, JSON.stringify(payload)],
      );
      return result.rows[0].result;
    }
    async function count(table: string) {
      return (
        await db.query<{ n: number }>(
          `select count(*)::integer as n from public.${table}`,
        )
      ).rows[0].n;
    }

    await t.test(
      "exclusão resolve a denúncia, audita e preserva conteúdo e reincidência",
      async () => {
        await seed();
        await action("report.delete", report);
        assert.equal(await count("posts"), 0);
        assert.equal(await count("admin_logs"), 1);
        const { rows } = await db.query<{
          result: {
            items: {
              preview: string;
              media_url: string;
              target_exists: boolean;
              subject: { report_count: number };
            }[];
            total: number;
          };
        }>("select public.admin_report_list('resolved',1) as result");
        assert.equal(rows[0].result.total, 1);
        assert.equal(rows[0].result.items[0].preview, "Conteúdo real");
        assert.equal(
          rows[0].result.items[0].media_url,
          "https://example.com/image.png",
        );
        assert.equal(rows[0].result.items[0].target_exists, false);
        assert.equal(rows[0].result.items[0].subject.report_count, 1);
        await assert.rejects(action("report.delete", report));
        assert.equal(await count("admin_logs"), 1);
      },
    );
    await t.test(
      "banimento e descarte produzem status e auditoria corretos",
      async () => {
        await seed();
        await action("report.ban", report);
        assert.equal(
          (
            await db.query<{ is_banned: boolean }>(
              "select is_banned from public.profiles where id=$1",
              [author],
            )
          ).rows[0].is_banned,
          true,
        );
        assert.equal(
          (
            await db.query<{ status: string }>(
              "select status from public.reports where id=$1",
              [report],
            )
          ).rows[0].status,
          "resolved",
        );
        await seed();
        await action("report.dismiss", report);
        assert.equal(
          (
            await db.query<{ status: string }>(
              "select status from public.reports where id=$1",
              [report],
            )
          ).rows[0].status,
          "dismissed",
        );
        assert.equal(await count("posts"), 1);
        assert.equal(await count("admin_logs"), 1);
      },
    );
    await t.test(
      "falha na auditoria desfaz encerramento e resolução das denúncias",
      async () => {
        await seed();
        await db.exec(`update public.reports set target_type='room',target_id='${room}';
        create function public.test_reject_log() returns trigger language plpgsql as $$begin raise exception 'Audit unavailable'; end$$;
        create trigger test_reject_log before insert on public.admin_logs for each row execute function public.test_reject_log();`);
        await assert.rejects(action("room.close", room));
        assert.equal(await count("rooms"), 1);
        assert.equal(
          (
            await db.query<{ status: string }>(
              "select status from public.reports where id=$1",
              [report],
            )
          ).rows[0].status,
          "pending",
        );
        await db.exec(
          "drop trigger test_reject_log on public.admin_logs; drop function public.test_reject_log();",
        );
        await action("room.close", room);
        assert.equal(await count("rooms"), 0);
        assert.equal(
          (
            await db.query<{ status: string }>(
              "select status from public.reports where id=$1",
              [report],
            )
          ).rows[0].status,
          "resolved",
        );
      },
    );
    await t.test(
      "selo e banimento registram antes/depois e rejeitam repetição",
      async () => {
        await seed();
        await action("user.is_verified", author, { value: true });
        await action("user.is_banned", author, { value: true });
        await action("user.is_banned", author, { value: false });
        assert.equal(await count("admin_logs"), 3);
        await assert.rejects(
          action("user.is_verified", author, { value: true }),
        );
        await assert.rejects(
          action("user.is_banned", author, { value: "true" }),
        );
        assert.equal(await count("admin_logs"), 3);
      },
    );
    await t.test(
      "comunicado alcança apenas ativos e retry não duplica notificações",
      async () => {
        await seed();
        const payload = {
          title: "Novidades",
          message: "Aviso oficial para a comunidade",
          request_id: request,
        };
        assert.equal(
          (await action("announcement.send", null, payload)).recipients,
          2,
        );
        assert.equal(
          (await action("announcement.send", null, payload)).duplicate,
          true,
        );
        assert.equal(await count("notifications"), 2);
        assert.equal(await count("admin_logs"), 1);
        assert.equal(
          (
            await db.query<{ n: number }>(
              "select count(*)::integer n from public.notifications where user_id=$1",
              [banned],
            )
          ).rows[0].n,
          0,
        );
        await assert.rejects(
          action("announcement.send", null, {
            ...payload,
            message: "Mensagem diferente",
          }),
        );
      },
    );
    await t.test(
      "usuário não pode falsificar avisos oficiais mesmo com permissões legadas",
      async () => {
        await seed();
        await action("announcement.send", null, {
          title: "Aviso",
          message: "Mensagem real",
          request_id: request,
        });
        await db.exec(`grant all on public.notifications to authenticated;
        create policy legacy_permissive on public.notifications for all to authenticated using(true) with check(true);
        set role authenticated;`);
        await assert.rejects(
          db.query(
            "insert into public.notifications(user_id,actor_id,type) values($1,$2,'official')",
            [author, founder],
          ),
        );
        await assert.rejects(
          db.query(
            "update public.notifications set message='Falso' where type='official'",
          ),
        );
        await assert.rejects(
          db.query("delete from public.notifications where type='official'"),
        );
        await db.query(
          "update public.notifications set is_read=true where user_id=$1",
          [author],
        );
        await db.exec(
          "reset role; drop policy legacy_permissive on public.notifications;",
        );
        assert.equal(await count("notifications"), 2);
      },
    );
    await t.test(
      "métricas completam 7 dias e respeitam a meia-noite de Brasília",
      async () => {
        await seed();
        await db.exec(
          `update public.profiles set created_at=(((now() at time zone 'America/Sao_Paulo')::date)::timestamp at time zone 'America/Sao_Paulo') - interval '1 minute' where id='${banned}';`,
        );
        const { rows } = await db.query<{
          result: {
            users: number;
            newToday: number;
            posts: number;
            growth: { users: number; posts: number }[];
          };
        }>("select public.admin_growth_metrics() as result");
        assert.equal(rows[0].result.users, 3);
        assert.equal(rows[0].result.newToday, 2);
        assert.equal(rows[0].result.posts, 1);
        assert.equal(rows[0].result.growth.length, 7);
        assert.equal(rows[0].result.growth[5].users, 1);
        assert.equal(rows[0].result.growth[6].users, 2);
      },
    );
    await t.test(
      "RPCs privadas e logs inacessíveis a anon e authenticated",
      async () => {
        for (const role of ["anon", "authenticated"]) {
          await db.exec(`set role ${role}`);
          await assert.rejects(
            db.query("select public.admin_growth_metrics()"),
          );
          await assert.rejects(
            db.query("select public.admin_report_list('pending',1)"),
          );
          await assert.rejects(action("room.close", room));
          await assert.rejects(db.query("select * from public.admin_logs"));
          await db.exec("reset role");
        }
        assert.equal(
          (
            await db.query<{ legacy: string | null }>(
              "select to_regprocedure('public.moderate_report(text,text)')::text as legacy",
            )
          ).rows[0].legacy,
          null,
        );
      },
    );
  } finally {
    await db.close();
  }
});
