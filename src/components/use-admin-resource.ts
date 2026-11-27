"use client";
import { useCallback, useEffect, useRef, useState } from "react";
export async function adminFetch<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(`/api/admin/${path}`, {
    cache: "no-store",
    ...options,
  });
  if (response.status === 401 || response.status === 403) {
    window.location.replace("/login");
    throw new Error("Acesso encerrado. Entre novamente.");
  }
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error ?? "Não foi possível concluir a operação.");
  return result as T;
}
export function useAdminResource<T>(
  path: string | null,
  version: number,
  pollMs = 0,
) {
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    loading: boolean;
    error: string;
    updatedAt: Date | null;
  }>({ path: null, data: null, loading: false, error: "", updatedAt: null });
  const generation = useRef(0);
  const inFlight = useRef<AbortSignal | null>(null);
  const load = useCallback(
    (signal: AbortSignal) => {
      if (!path || (inFlight.current === signal && !signal.aborted)) return;
      inFlight.current = signal;
      const current = ++generation.current;
      setState((s) => ({
        ...s,
        path,
        data: s.path === path ? s.data : null,
        loading: true,
        error: "",
      }));
      void adminFetch<T>(path, { signal })
        .then((data) => {
          if (!signal.aborted && current === generation.current)
            setState({
              path,
              data,
              loading: false,
              error: "",
              updatedAt: new Date(),
            });
        })
        .catch((e) => {
          if (!signal.aborted && current === generation.current)
            setState((s) => ({
              ...s,
              loading: false,
              error: e instanceof Error ? e.message : "Falha de conexão.",
            }));
        })
        .finally(() => {
          if (current === generation.current) inFlight.current = null;
        });
    },
    [path],
  );
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    const refresh = () => {
      if (!document.hidden) load(controller.signal);
    };
    const timer = pollMs ? setInterval(refresh, pollMs) : undefined;
    if (pollMs) window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [load, version, pollMs]);
  return {
    ...state,
    data: state.path === path ? state.data : null,
    loading: Boolean(path) && (state.path !== path || state.loading),
  };
}
