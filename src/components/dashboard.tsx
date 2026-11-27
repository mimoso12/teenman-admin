"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type {
  AuditLog,
  Metrics,
  Module,
  PageData,
  Profile,
  Report,
  Room,
} from "@/lib/types";
import { adminFetch, useAdminResource } from "./use-admin-resource";
import {
  Avatar,
  ConfirmDialog,
  Empty,
  formatDate,
  formatNumber,
  Pager,
  safeMedia,
} from "./ui";
import GrowthChart from "./growth-chart";

const modules: {
  id: Module;
  icon: string;
  label: string;
  description: string;
}[] = [
  {
    id: "overview",
    icon: "📊",
    label: "Visão Geral",
    description: "Acompanhe o crescimento e a saúde da comunidade.",
  },
  {
    id: "reports",
    icon: "🚨",
    label: "Denúncias",
    description: "Contexto completo para decisões de Trust & Safety.",
  },
  {
    id: "rooms",
    icon: "🎙️",
    label: "Salas ao Vivo",
    description: "Acompanhe as conversas e intervenha quando necessário.",
  },
  {
    id: "users",
    icon: "👥",
    label: "Usuários",
    description: "Gerencie o acesso e a identidade da comunidade.",
  },
  {
    id: "communications",
    icon: "📢",
    label: "Comunicados & Logs",
    description: "Mantenha a comunidade informada e cada ação registrada.",
  },
];
const actionNames: Record<string, string> = {
  "report.delete": "Conteúdo removido",
  "report.ban": "Conta banida por denúncia",
  "report.dismiss": "Denúncia ignorada",
  "room.close": "Sala encerrada",
  "user.is_banned": "Status de banimento alterado",
  "user.is_verified": "Selo de verificação alterado",
  "announcement.send": "Comunicado global enviado",
};
type Confirmation = {
  title: string;
  description: string;
  path: string;
  method: string;
  payload: object;
};

export default function Dashboard({
  email,
  module,
}: {
  email: string;
  module: Module;
}) {
  const publicEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL;
  if (!publicEmail || email !== publicEmail)
    return (
      <main className="login-shell">
        <section className="login-card border border-zinc-800">
          <h1>Acesso bloqueado</h1>
          <p className="muted">
            A conta autenticada precisa corresponder exatamente ao e-mail do
            fundador configurado no build.
          </p>
          <a href="/login">Voltar ao login</a>
        </section>
      </main>
    );
  return <ControlCenter key={module} email={email} module={module} />;
}
function ControlCenter({ email, module }: { email: string; module: Module }) {
  const current = modules.find((item) => item.id === module)!;
  const [version, setVersion] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("pending");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState("");
  const [notice, setNotice] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const metrics = useAdminResource<Metrics>(
    "metrics",
    version,
    module === "rooms" ? 10000 : 0,
  );
  const path =
    module === "reports"
      ? `reports?status=${status}&page=${page}`
      : module === "users"
        ? `users?q=${encodeURIComponent(search)}&page=${page}`
        : module === "rooms"
          ? `rooms?page=${page}`
          : module === "communications"
            ? `logs?page=${page}`
            : null;
  const resource = useAdminResource<
    PageData<Report | Profile | Room | AuditLog>
  >(path, version, module === "rooms" ? 10000 : 0);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    const check = () => {
      void adminFetch<{ email: string }>("session")
        .then((session) => {
          if (session.email !== process.env.NEXT_PUBLIC_ADMIN_EMAIL)
            window.location.replace("/login");
        })
        .catch(() => {});
    };
    const timer = setInterval(check, 60000);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, []);
  function confirm(action: Confirmation) {
    setMutationError("");
    setNotice("");
    setConfirmation(action);
  }
  async function mutate() {
    if (!confirmation || busy) return;
    setBusy(true);
    setMutationError("");
    try {
      const result = await adminFetch<{ recipients?: number }>(
        confirmation.path,
        {
          method: confirmation.method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(confirmation.payload),
        },
      );
      setNotice(
        result.recipients !== undefined
          ? `Comunicado enviado para ${formatNumber(result.recipients)} usuários ativos.`
          : "Ação concluída e registrada no histórico de auditoria.",
      );
      if (confirmation.path === "announcements") {
        setTitle("");
        setMessage("");
        setRequestId(null);
      }
      setConfirmation(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setMutationError(e instanceof Error ? e.message : "Falha de conexão.");
    } finally {
      setBusy(false);
    }
  }
  function moderate(report: Report, action: string) {
    confirm({
      title:
        action === "delete"
          ? report.target_type === "room"
            ? "Encerrar esta sala?"
            : "Apagar este post?"
          : action === "ban"
            ? "Banir esta conta?"
            : "Ignorar esta denúncia?",
      description: `Denúncia: ${report.reason}. A ação será aplicada aos dados reais e registrada em auditoria.`,
      path: "moderate",
      method: "POST",
      payload: { id: report.id, action },
    });
  }
  function updateUser(user: Profile, field: "is_banned" | "is_verified") {
    const label =
      field === "is_banned"
        ? user.is_banned
          ? "Desbanir"
          : "Banir"
        : user.is_verified
          ? "Remover o selo de"
          : "Verificar";
    confirm({
      title: `${label} ${user.name ?? user.username ?? "usuário"}?`,
      description:
        "A alteração do perfil será registrada com data, hora e sua identificação.",
      path: "users",
      method: "PATCH",
      payload: { id: user.id, field, value: !user[field] },
    });
  }
  const waiting = resource.loading && !resource.data;
  return (
    <div className="app-shell">
      <aside className="sidebar border-r border-zinc-800">
        <Link className="brand" href="/">
          teenman<span>®</span>
        </Link>
        <p className="eyebrow brand-subtitle">CONTROL CENTER</p>
        <div className="workspace">
          <span className="workspace-icon">T</span>
          <div>
            Teenman<span>Trust & Safety</span>
          </div>
          <span className="workspace-lock" aria-label="Acesso restrito">
            ⌑
          </span>
        </div>
        <p className="nav-label">ADMINISTRAÇÃO</p>
        <nav aria-label="Módulos administrativos">
          {modules.map((item) => (
            <Link
              key={item.id}
              prefetch={false}
              href={item.id === "overview" ? "/" : `/?module=${item.id}`}
              className={module === item.id ? "nav-link active" : "nav-link"}
              aria-current={module === item.id ? "page" : undefined}
            >
              <span aria-hidden="true">{item.icon}</span>
              {item.label}
              {item.id === "reports" && metrics.data && (
                <b>{formatNumber(metrics.data.reports)}</b>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-note">
          <span>ADMINISTRADOR</span>
          <p>
            Decisões responsáveis.
            <br />
            Comunidade protegida.
          </p>
        </div>
        <div className="sidebar-bottom">
          <Avatar name="Fundador" />
          <div className="identity">
            Fundador<span title={email}>{email}</span>
          </div>
          <button
            aria-label="Sair da conta"
            disabled={busy}
            onClick={async () => {
              try {
                const response = await fetch("/api/auth/logout", {
                  method: "POST",
                });
                if (!response.ok) throw new Error();
                window.location.replace("/login");
              } catch {
                setNotice("Não foi possível sair. Tente novamente.");
              }
            }}
          >
            Sair
          </button>
        </div>
      </aside>
      <div className="main-wrap">
        <header className="topbar">
          <span>
            Workspace <span className="slash">/</span>
            <strong>{current.label}</strong>
          </span>
          <span className="restricted">ACESSO EXCLUSIVO · FUNDADOR</span>
        </header>
        <main className="dashboard">
          <div className="page-heading">
            <div>
              <p className="eyebrow">
                TEENMAN /{" "}
                {module === "reports" ? "TRUST & SAFETY" : "ADMINISTRAÇÃO"}
              </p>
              <h1>
                {current.label}
                <span>.</span>
              </h1>
              <p className="muted">{current.description}</p>
            </div>
            <button
              disabled={busy || metrics.loading || resource.loading}
              onClick={() => setVersion((v) => v + 1)}
            >
              ↻ Atualizar dados
            </button>
          </div>
          {notice && (
            <div className="message success" role="status">
              {notice}
            </div>
          )}
          {metrics.error && (
            <div className="message error" role="alert">
              Métricas indisponíveis: {metrics.error}{" "}
              <button onClick={() => setVersion((v) => v + 1)}>
                Tentar novamente
              </button>
            </div>
          )}
          <section className="metrics" aria-label="Métricas da comunidade">
            {(
              [
                {
                  key: "users",
                  label: "Total de usuários",
                  icon: "👥",
                  note: "Perfis na comunidade",
                },
                {
                  key: "newToday",
                  label: "Novos hoje",
                  icon: "✦",
                  note: "Cadastros · Brasília",
                },
                {
                  key: "posts",
                  label: "Total de posts",
                  icon: "▤",
                  note: "Publicações existentes",
                },
                {
                  key: "rooms",
                  label: "Salas ativas",
                  icon: "🎙️",
                  note: "Salas abertas agora",
                },
                {
                  key: "reports",
                  label: "Denúncias pendentes",
                  icon: "⚑",
                  note: "Aguardando revisão",
                },
              ] as const
            ).map((item) => (
              <article
                key={item.key}
                className={`metric border border-zinc-800 ${item.key === "reports" ? "metric-alert" : ""}`}
              >
                <div>
                  {item.label}
                  <span aria-hidden="true">{item.icon}</span>
                </div>
                <strong>
                  {metrics.data ? formatNumber(metrics.data[item.key]) : "—"}
                </strong>
                <p>{item.note}</p>
              </article>
            ))}
          </section>
          {module === "overview" && (
            <>
              {metrics.data ? (
                <GrowthChart metrics={metrics.data} />
              ) : (
                <section className="panel border border-zinc-800">
                  <Empty
                    title={
                      metrics.loading
                        ? "Carregando crescimento…"
                        : "Métricas indisponíveis"
                    }
                  >
                    Os dados serão exibidos quando a conexão com o Supabase
                    estiver pronta.
                  </Empty>
                </section>
              )}
              <div className="overview-links">
                {modules.slice(1, 4).map((item) => (
                  <Link
                    prefetch={false}
                    href={`/?module=${item.id}`}
                    key={item.id}
                    className="overview-card border border-zinc-800"
                  >
                    <span aria-hidden="true">{item.icon}</span>
                    <h2>{item.label}</h2>
                    <p>{item.description}</p>
                    <span className="text-link">Abrir módulo</span>
                  </Link>
                ))}
              </div>
            </>
          )}
          {module !== "overview" && (
            <section className="panel border border-zinc-800">
              <div className="section-heading">
                <div>
                  <h2>
                    {module === "reports"
                      ? "Central Trust & Safety"
                      : module === "users"
                        ? "Perfis da comunidade"
                        : module === "rooms"
                          ? "Monitoramento de salas"
                          : "Comunicação oficial"}
                  </h2>
                  <p className="muted">
                    {module === "rooms"
                      ? "Atualização automática a cada 10 segundos enquanto esta página estiver visível."
                      : module === "reports"
                        ? "Analise o contexto antes de tomar uma decisão."
                        : module === "users"
                          ? "Busca por nome ou @username. Todas as alterações geram auditoria."
                          : "Uma notificação para cada perfil não banido, incluindo o fundador se ativo."}
                  </p>
                </div>
                <span className="tag">
                  {module === "rooms"
                    ? "MONITORAMENTO ATIVO"
                    : module === "reports"
                      ? "REVISÃO MANUAL"
                      : "ACESSO RESTRITO"}
                </span>
              </div>
              {module === "reports" && (
                <div
                  className="tabs"
                  role="tablist"
                  aria-label="Status das denúncias"
                >
                  {[
                    { key: "pending", label: "Pendentes" },
                    { key: "resolved", label: "Resolvidas" },
                    { key: "dismissed", label: "Ignoradas" },
                  ].map((filter) => (
                    <button
                      role="tab"
                      aria-selected={status === filter.key}
                      className={status === filter.key ? "selected" : ""}
                      key={filter.key}
                      onClick={() => {
                        setStatus(filter.key);
                        setPage(1);
                      }}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              )}
              {module === "users" && (
                <div className="search-wrap">
                  <label className="sr-only" htmlFor="user-search">
                    Buscar usuário por nome ou username
                  </label>
                  <input
                    id="user-search"
                    type="search"
                    placeholder="Buscar por nome ou @username…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <span>Busca instantânea</span>
                </div>
              )}
              {module === "communications" && (
                <form
                  className="announcement-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const id = requestId ?? crypto.randomUUID();
                    setRequestId(id);
                    confirm({
                      title: "Enviar notificação global?",
                      description: `“${title}” será enviado a todos os perfis ativos. O disparo e a quantidade de destinatários serão registrados.`,
                      path: "announcements",
                      method: "POST",
                      payload: { title, message, requestId: id },
                    });
                  }}
                >
                  <div className="form-heading">
                    <span className="announcement-icon" aria-hidden="true">
                      📢
                    </span>
                    <div>
                      <h3>Enviar Notificação Global</h3>
                      <p className="muted">
                        Novidades e avisos oficiais para a comunidade Teenman.
                      </p>
                    </div>
                  </div>
                  <label htmlFor="notice-title">Título do comunicado</label>
                  <input
                    id="notice-title"
                    required
                    maxLength={100}
                    value={title}
                    disabled={busy}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setRequestId(null);
                    }}
                    placeholder="Ex.: Novidades no Teenman"
                  />
                  <label htmlFor="notice-message">Mensagem</label>
                  <textarea
                    id="notice-message"
                    required
                    maxLength={1000}
                    value={message}
                    disabled={busy}
                    onChange={(e) => {
                      setMessage(e.target.value);
                      setRequestId(null);
                    }}
                    placeholder="Escreva o aviso oficial…"
                    rows={4}
                  />
                  <div className="form-footer">
                    <span>{message.length}/1.000 caracteres</span>
                    <button
                      className="primary"
                      disabled={busy || !title.trim() || !message.trim()}
                    >
                      Revisar e enviar comunicado
                    </button>
                  </div>
                </form>
              )}
              {module === "communications" && (
                <div className="audit-heading">
                  <h2>Histórico de Auditoria</h2>
                  <p className="muted">
                    Ações administrativas · horário de Brasília
                  </p>
                </div>
              )}
              {resource.error && (
                <div className="message error" role="alert">
                  {resource.error}{" "}
                  {resource.data &&
                    "Os dados exibidos podem estar desatualizados."}
                  <button onClick={() => setVersion((v) => v + 1)}>
                    Tentar novamente
                  </button>
                </div>
              )}
              {waiting ? (
                <div className="empty" role="status">
                  Carregando dados reais do Supabase…
                </div>
              ) : !resource.data ? (
                <Empty title="Dados indisponíveis">
                  Verifique a configuração do banco e tente novamente.
                </Empty>
              ) : resource.data.items.length === 0 ? (
                <Empty
                  title={
                    module === "reports"
                      ? "Nenhuma denúncia neste filtro."
                      : module === "users"
                        ? "Nenhum perfil encontrado."
                        : module === "rooms"
                          ? "Nenhuma sala ativa."
                          : "Nenhuma ação registrada ainda."
                  }
                >
                  {module === "reports"
                    ? "As denúncias aparecerão aqui quando forem recebidas."
                    : undefined}
                </Empty>
              ) : (
                <>
                  {module === "reports" && (
                    <div className="report-list">
                      {(resource.data.items as Report[]).map((report) => (
                        <article className="report" key={report.id}>
                          <div className="report-top">
                            <div className="badges">
                              <span className="type-tag">
                                {report.target_type === "post"
                                  ? "PUBLICAÇÃO"
                                  : report.target_type === "room"
                                    ? "SALA"
                                    : "PERFIL"}
                              </span>
                              <span className="status-tag">
                                {report.status === "pending"
                                  ? "Pendente"
                                  : report.status === "dismissed"
                                    ? "Ignorada"
                                    : "Resolvida"}
                              </span>
                              {!report.target_exists && (
                                <span className="status-tag">
                                  Alvo removido · histórico
                                </span>
                              )}
                            </div>
                            <time dateTime={report.created_at}>
                              {formatDate(report.created_at)}
                            </time>
                          </div>
                          <h3>{report.reason}</h3>
                          <div className="subject-row">
                            <Avatar
                              url={report.subject.avatar_url}
                              name={report.subject.name ?? "?"}
                            />
                            <div>
                              <strong>
                                {report.subject.name ?? "Perfil indisponível"}{" "}
                                {report.subject.is_verified && (
                                  <span className="verified" title="Verificado">
                                    ✦
                                  </span>
                                )}
                              </strong>
                              <span>
                                @{report.subject.username ?? "indisponível"}{" "}
                                {report.subject.is_banned && "· Banido"}
                              </span>
                            </div>
                            <span className="report-count">
                              {formatNumber(report.subject.report_count)}{" "}
                              denúncias acumuladas
                            </span>
                          </div>
                          <blockquote>
                            {report.preview || "Post sem texto."}
                          </blockquote>
                          {safeMedia(report.media_url) &&
                            (report.media_type === "video" ? (
                              <video
                                className="report-media"
                                src={safeMedia(report.media_url)!}
                                controls
                                preload="none"
                              />
                            ) : (
                              <a
                                href={safeMedia(report.media_url)!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="media-link"
                              >
                                <img
                                  className="report-media"
                                  src={safeMedia(report.media_url)!}
                                  alt="Imagem do post denunciado"
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                />
                              </a>
                            ))}
                          {report.status === "pending" && (
                            <div className="actions">
                              <button
                                className="danger"
                                disabled={
                                  busy ||
                                  report.target_type === "user" ||
                                  !report.target_exists
                                }
                                onClick={() => moderate(report, "delete")}
                              >
                                {report.target_type === "room"
                                  ? "🗑️ Encerrar Sala"
                                  : "🗑️ Apagar Post"}
                              </button>
                              <button
                                disabled={
                                  busy ||
                                  !report.subject_user_id ||
                                  report.subject.is_banned == null
                                }
                                onClick={() => moderate(report, "ban")}
                              >
                                🚫 Banir Conta
                              </button>
                              <button
                                disabled={busy}
                                onClick={() => moderate(report, "dismiss")}
                              >
                                ✅ Ignorar
                              </button>
                            </div>
                          )}
                          <p className="record-id">Denúncia {report.id}</p>
                        </article>
                      ))}
                    </div>
                  )}
                  {module === "users" && (
                    <div className="user-list">
                      {(resource.data.items as Profile[]).map((user) => (
                        <article className="user-row" key={user.id}>
                          <Avatar
                            url={user.avatar_url}
                            name={user.name ?? user.username ?? "?"}
                          />
                          <div className="user-details">
                            <h3>
                              {user.name ?? "Sem nome"}{" "}
                              {user.is_verified && (
                                <span className="verified" title="Verificado">
                                  ✦ Verificado
                                </span>
                              )}
                            </h3>
                            <p>
                              @{user.username ?? "sem-username"}{" "}
                              <span
                                className={
                                  user.is_banned
                                    ? "status-pill banned"
                                    : "status-pill"
                                }
                              >
                                {user.is_banned ? "Banido" : "Ativo"}
                              </span>
                            </p>
                            <span className="user-date">
                              Cadastro: {formatDate(user.created_at, true)}
                            </span>
                          </div>
                          <div className="actions">
                            <button
                              disabled={busy}
                              onClick={() => updateUser(user, "is_verified")}
                            >
                              {user.is_verified
                                ? "✓ Remover Verificado"
                                : "✓ Dar Verificado"}
                            </button>
                            <button
                              disabled={busy}
                              className={user.is_banned ? "" : "danger"}
                              onClick={() => updateUser(user, "is_banned")}
                            >
                              {user.is_banned ? "Desbanir" : "🚫 Banir"}
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                  {module === "rooms" && (
                    <div className="room-list">
                      {(resource.data.items as Room[]).map((room) => (
                        <article className="room-row" key={room.id}>
                          <div className="room-symbol" aria-hidden="true">
                            🎙️
                          </div>
                          <div className="room-details">
                            <div className="room-title">
                              <h3>{room.name}</h3>
                              <span className="status-pill">Ativa</span>
                            </div>
                            <p>Criada em {formatDate(room.created_at)}</p>
                            <p className="record-id">
                              Criador: {room.created_by}
                            </p>
                          </div>
                          <button
                            className="danger"
                            disabled={busy}
                            onClick={() =>
                              confirm({
                                title: "Encerrar esta sala?",
                                description: `A sala “${room.name}” será removida imediatamente, junto com suas mensagens. Denúncias pendentes da sala serão resolvidas e o encerramento será auditado.`,
                                path: "rooms",
                                method: "DELETE",
                                payload: { id: room.id },
                              })
                            }
                          >
                            🛑 Encerrar Sala
                          </button>
                        </article>
                      ))}
                    </div>
                  )}
                  {module === "communications" && (
                    <div className="table-scroll">
                      <table className="audit-table">
                        <caption className="sr-only">
                          Histórico de ações do administrador
                        </caption>
                        <thead>
                          <tr>
                            <th>Data e hora</th>
                            <th>Ação</th>
                            <th>Administrador</th>
                            <th>Alvo / detalhes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(resource.data.items as AuditLog[]).map((log) => (
                            <tr key={log.id}>
                              <td>
                                <time dateTime={log.created_at}>
                                  {formatDate(log.created_at)}
                                </time>
                              </td>
                              <td>
                                <strong>
                                  {actionNames[log.action] ?? log.action}
                                </strong>
                              </td>
                              <td>{log.actor_email}</td>
                              <td>
                                <details>
                                  <summary>
                                    {log.target_type === "announcement"
                                      ? `${String(log.details.recipients)} destinatários`
                                      : (log.target_id?.slice(0, 8) ??
                                        "Detalhes")}
                                  </summary>
                                  <p className="record-id">{log.target_id}</p>
                                  <pre>
                                    {JSON.stringify(log.details, null, 2)}
                                  </pre>
                                </details>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
              {resource.data && (
                <Pager
                  page={page}
                  total={resource.data.total}
                  pageSize={resource.data.pageSize}
                  busy={resource.loading || busy}
                  onChange={setPage}
                />
              )}
              <footer className="panel-footer">
                <span>
                  {resource.loading ? "ATUALIZANDO…" : "DADOS DO SUPABASE"}
                </span>
                <span>
                  {resource.updatedAt
                    ? `Atualizado às ${resource.updatedAt.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
                    : "Teenman Control Center"}
                </span>
              </footer>
            </section>
          )}
          <footer className="page-footer">
            <span>Uma comunidade melhor começa com cuidado.</span>
            <span>TEENMAN © {new Date().getFullYear()} · TRUST & SAFETY</span>
          </footer>
        </main>
      </div>
      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          busy={busy}
          error={mutationError}
          onClose={() => setConfirmation(null)}
          onConfirm={() => void mutate()}
        >
          {confirmation.description}
        </ConfirmDialog>
      )}
    </div>
  );
}
