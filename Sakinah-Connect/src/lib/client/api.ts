"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: any,
  ) {
    super(message);
  }
}

export const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random());

const emit = (name: string) => typeof window !== "undefined" && window.dispatchEvent(new Event(name));

export async function api<T = any>(method: string, path: string, body?: unknown, opts: { key?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { "x-requested-with": "sakinah-build" };
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  if (opts.key) headers["idempotency-key"] = opts.key;
  let res: Response;
  try {
    res = await fetch("/api" + path, { method, headers, body: payload, credentials: "same-origin", cache: "no-store" });
  } catch {
    emit("sb:offline");
    throw new ApiError(0, "network", "Connection lost. Your changes were not saved; your text is kept.");
  }
  emit("sb:online");
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error;
    if (res.status === 401 && e?.code === "unauthenticated") emit("sb:unauthenticated");
    throw new ApiError(res.status, e?.code ?? "error", e?.message ?? "Something went wrong.", e?.details);
  }
  return data as T;
}

export const get = <T = any>(p: string) => api<T>("GET", p);
export const post = <T = any>(p: string, b?: unknown, key?: string) => api<T>("POST", p, b ?? {}, { key });
export const put = <T = any>(p: string, b: unknown) => api<T>("PUT", p, b);
export const patch = <T = any>(p: string, b: unknown) => api<T>("PATCH", p, b);
export const del = <T = any>(p: string) => api<T>("DELETE", p);

/** Upload with real progress (fetch cannot report upload progress). */
export function upload(path: string, file: File, onProgress: (pct: number) => void, key: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.set("file", file);
    xhr.open("POST", "/api" + path);
    xhr.setRequestHeader("x-requested-with", "sakinah-build");
    xhr.setRequestHeader("idempotency-key", key);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => {
      emit("sb:offline");
      reject(new ApiError(0, "network", "Upload failed: connection lost. You can retry."));
    };
    xhr.onload = () => {
      let data: any = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(xhr.status, data?.error?.code ?? "error", data?.error?.message ?? "Upload failed.", data?.error?.details));
    };
    xhr.send(form);
  });
}

// ------------------------------------------------------------------ polling data hook
const listeners = new Set<() => void>();
/** Refresh every active view right after a write. */
export function invalidateAll() {
  listeners.forEach((f) => f());
}

export function useApi<T = any>(path: string | null, opts: { poll?: number } = {}) {
  const poll = opts.poll ?? 10_000;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
  const pathRef = useRef(path);
  pathRef.current = path;

  const load = useCallback(async (silent = false) => {
    const p = pathRef.current;
    if (!p) return;
    const my = ++seq.current;
    if (!silent) setLoading(true);
    try {
      const d = await get<T>(p);
      if (my !== seq.current) return;
      setData(d);
      setError(null);
    } catch (e) {
      if (my !== seq.current) return;
      setError(e as ApiError);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!path) return;
    load(false);
  }, [path, load]);

  useEffect(() => {
    const refresh = () => load(true);
    listeners.add(refresh);
    const onFocus = () => document.visibilityState === "visible" && load(true);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const timer = poll > 0 ? setInterval(() => document.visibilityState === "visible" && load(true), poll) : undefined;
    return () => {
      listeners.delete(refresh);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      if (timer) clearInterval(timer);
    };
  }, [load, poll]);

  return { data, error, loading, refresh: () => load(true), reload: () => load(false) };
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
