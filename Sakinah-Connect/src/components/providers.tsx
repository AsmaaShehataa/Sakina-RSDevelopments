"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useApi, ApiError } from "@/lib/client/api";
import { I18nProvider, useT } from "@/lib/client/i18n";
import { Modal } from "./ui";

// ------------------------------------------------------------------ types
export type Member = {
  id: string;
  display_name: string;
  email: string | null;
  role: "super_admin" | "employee" | "manager";
  state: "pending" | "active" | "inactive";
  is_protected: boolean;
  version: number;
  last_login_at: string | null;
};
export type Session = {
  me: Member & {
    preferences: {
      language?: "en" | "ar";
      preferred_view?: string;
      planner_provider?: "google" | "outlook" | "sakinah" | null;
      notifications?: Record<string, boolean>;
    };
  };
  workspace: { id: string; name: string; company_name: string; primary_language: "en" | "ar"; secondary_language: "en" | "ar" | null; timezone: string; date_format: string; time_format: "12-hour" | "24-hour"; version: number };
  members: Member[];
  capabilities?: {
    is_super_admin: boolean;
    department_admin_ids: string[];
    sprint_admin_ids: string[];
    primary_department_id: string | null;
    home_path: string;
  };
  badges: { reviews_ready: number; reviews_in_review: number; notifications_unread: number };
};

type SessionCtx = {
  session: Session | null;
  refresh: () => void;
  isOwner: boolean;
  isAdmin: boolean;
  canReview: boolean;
  memberName: (id: string | null | undefined) => string;
};
const SessionContext = createContext<SessionCtx>({
  session: null,
  refresh: () => {},
  isOwner: false,
  isAdmin: false,
  canReview: false,
  memberName: () => "",
});
export const useSession = () => useContext(SessionContext);

// ------------------------------------------------------------------ toast
type Toast = { id: number; kind: "info" | "success" | "error"; text: string };
type ToastCtx = { toast: (text: string, kind?: Toast["kind"]) => void; error: (e: unknown) => void };
const ToastContext = createContext<ToastCtx>({ toast: () => {}, error: () => {} });
export const useToast = () => useContext(ToastContext);

// ------------------------------------------------------------------ confirm
type ConfirmOpts = { title: string; message: string; confirmLabel?: string; danger?: boolean };
const ConfirmContext = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);

const PUBLIC_PATHS = ["/login", "/activate", "/reset", "/forgot", "/signup"];

function Inner({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));
  const { data, refresh } = useApi<Session>(isPublic ? null : "/session", { poll: 10_000 });
  const { t } = useT();

  useEffect(() => {
    const on = () => !isPublic && router.replace("/login?expired=1");
    window.addEventListener("sb:unauthenticated", on);
    return () => window.removeEventListener("sb:unauthenticated", on);
  }, [router, isPublic]);

  // connection state
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const off = () => setOffline(true);
    const on = () => setOffline(false);
    window.addEventListener("sb:offline", off);
    window.addEventListener("sb:online", on);
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      window.removeEventListener("sb:offline", off);
      window.removeEventListener("sb:online", on);
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, []);

  // toasts
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const lastErrorToast = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const toast = useCallback((text: string, kind: Toast["kind"] = "info") => {
    if (kind === "error") {
      const now = Date.now();
      if (lastErrorToast.current.text === text && now - lastErrorToast.current.at < 2500) return;
      lastErrorToast.current = { text, at: now };
    }
    const id = nextId.current++;
    setToasts((x) => [...x.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), kind === "error" ? 7000 : 3500);
  }, []);
  const error = useCallback(
    (e: unknown) => {
      const err = e as ApiError;
      toast(err?.message || t("error.generic"), "error");
    },
    [toast, t],
  );

  // confirm
  const [confirmState, setConfirm] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setConfirm({ ...o, resolve })), []);

  const members = data?.members;
  const session = useMemo<SessionCtx>(() => {
    const role = data?.me.role;
    return {
      session: data,
      refresh,
      isOwner: role === "super_admin",
      // UI hint only — domain authority is membership-scoped on the server
      isAdmin: role === "super_admin",
      canReview: role === "super_admin",
      memberName: (id) => (id ? (members?.find((m) => m.id === id)?.display_name ?? "") : ""),
    };
  }, [data, refresh, members]);

  return (
    <I18nProvider preferred={data?.me.preferences?.language ?? undefined}>
      <SessionContext.Provider value={session}>
        <ToastContext.Provider value={{ toast, error }}>
          <ConfirmContext.Provider value={confirm}>
            {children}
            {offline && (
              <div className="banner offline" role="status">
                {t("offline.banner")}
              </div>
            )}
            <div className="toasts" aria-live="polite">
              {toasts.map((x) => (
                <div key={x.id} className={`toast ${x.kind}`} role={x.kind === "error" ? "alert" : "status"}>
                  {x.text}
                </div>
              ))}
            </div>
            {confirmState && (
              <ConfirmDialog
                {...confirmState}
                onClose={(v) => {
                  confirmState.resolve(v);
                  setConfirm(null);
                }}
              />
            )}
          </ConfirmContext.Provider>
        </ToastContext.Provider>
      </SessionContext.Provider>
    </I18nProvider>
  );
}

function ConfirmDialog({ title, message, confirmLabel, danger, onClose }: ConfirmOpts & { onClose: (v: boolean) => void }) {
  const { t } = useT();
  return (
    <Modal open title={title} onClose={() => onClose(false)} small>
      <p className="muted" style={{ margin: "0 0 16px", lineHeight: 1.5 }}>
        {message}
      </p>
      <div className="row end gap8">
        <button className="btn" onClick={() => onClose(false)}>
          {t("common.cancel")}
        </button>
        <button className={`btn ${danger ? "danger" : "primary"}`} onClick={() => onClose(true)} autoFocus>
          {confirmLabel ?? t("common.confirm")}
        </button>
      </div>
    </Modal>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <Inner>{children}</Inner>
    </I18nProvider>
  );
}
