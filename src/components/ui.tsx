"use client";
import { useEffect, useRef, useState } from "react";
export const formatNumber = (value: number) => value.toLocaleString("pt-BR");
export function formatDate(value: string, short = false) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: short ? "short" : "medium",
    ...(short ? {} : { timeStyle: "short" }),
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}
export function safeMedia(url: string | null | undefined) {
  try {
    return url && new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
export function Avatar({ url, name }: { url?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const src = safeMedia(url);
  return (
    <div className="avatar">
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        name.slice(0, 1).toUpperCase()
      )}
    </div>
  );
}
export function Pager({
  page,
  total,
  pageSize,
  busy,
  onChange,
}: {
  page: number;
  total: number;
  pageSize: number;
  busy: boolean;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pager">
      <span>
        {formatNumber(total)} registros · Página {page} de {pages}
      </span>
      <div>
        <button disabled={page <= 1 || busy} onClick={() => onChange(page - 1)}>
          Anterior
        </button>
        <button
          disabled={page >= pages || busy}
          onClick={() => onChange(page + 1)}
        >
          Próxima
        </button>
      </div>
    </div>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon" aria-hidden="true">
        ◇
      </span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
export function ConfirmDialog({
  title,
  children,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  title: string;
  children: React.ReactNode;
  busy: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="confirm-dialog border border-zinc-800"
      aria-labelledby="confirm-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <p className="eyebrow">CONFIRMAR AÇÃO</p>
      <h2 id="confirm-title">{title}</h2>
      <div className="muted dialog-copy">{children}</div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions dialog-actions">
        <button autoFocus disabled={busy} onClick={onClose}>
          Cancelar
        </button>
        <button className="primary" disabled={busy} onClick={onConfirm}>
          {busy ? "Aplicando…" : "Confirmar ação"}
        </button>
      </div>
    </dialog>
  );
}
