"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bell, ChevronRight, FolderKanban, Globe, LayoutDashboard, ListChecks, LogOut, Menu as MenuIcon, MessageSquareText, Search, Settings as SettingsIcon, Sun, X } from "lucide-react";
import { useT } from "@/lib/client/i18n";
import { api, get, post, useApi, useDebounced, invalidateAll } from "@/lib/client/api";
import { Avatar, Menu, Spinner, StageChip } from "./ui";
import { useSession, useToast } from "./providers";
import { fmtTime } from "@/lib/shared/format";
import { TaskPanelHost } from "./task-panel";

// ------------------------------------------------------------------ breadcrumbs
type Crumb = { label: string; href?: string };
const CrumbCtx = createContext<{ crumbs: Crumb[]; set: (c: Crumb[]) => void }>({ crumbs: [], set: () => {} });
export function useCrumbs(crumbs: Crumb[]) {
  const { set } = useContext(CrumbCtx);
  const key = JSON.stringify(crumbs);
  useEffect(() => {
    set(crumbs);
    return () => set([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="logo" style={{ width: size, height: size, fontSize: size * 0.55 }} aria-hidden>
      S
    </span>
  );
}
export { Logo };

// ------------------------------------------------------------------ search
function SearchBox() {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const dq = useDebounced(q.trim(), 300);
  const { data, loading } = useApi<{ projects: any[]; tasks: any[] }>(dq ? `/search?q=${encodeURIComponent(dq)}` : null, { poll: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
      }
    };
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", k);
    document.addEventListener("mousedown", away);
    return () => {
      document.removeEventListener("keydown", k);
      document.removeEventListener("mousedown", away);
    };
  }, []);

  const go = (href: string) => {
    setOpen(false);
    setQ("");
    router.push(href);
  };
  const empty = dq && data && !data.projects.length && !data.tasks.length;
  return (
    <div className="search" ref={ref}>
      <Search size={15} />
      <input
        ref={input}
        value={q}
        onChange={(e) => (setQ(e.target.value), setOpen(true))}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => e.key === "Escape" && (setOpen(false), input.current?.blur())}
        placeholder={t("search.placeholder")}
        aria-label={t("search.placeholder")}
      />
      <kbd>⌘K</kbd>
      {open && dq && (
        <div className="search-pop" role="listbox">
          {loading && !data && (
            <div className="search-empty">
              <Spinner />
            </div>
          )}
          {data?.projects.map((p) => (
            <button key={p.id} className="search-item" onClick={() => go(`/projects/${p.id}`)}>
              <FolderKanban size={14} />
              <span className="grow ellipsis">{p.name}</span>
              <span className="muted small">{t("search.project")}</span>
            </button>
          ))}
          {data?.tasks.map((x) => (
            <button key={x.id} className="search-item" onClick={() => go(`${pathname}?task=${x.key}`)}>
              <span className="mono small">{x.key}</span>
              <span className="grow ellipsis">{x.title}</span>
              <StageChip stage={x.stage} />
            </button>
          ))}
          {empty && <div className="search-empty muted">{t("search.none")}</div>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ notifications
function Bell_() {
  const { t, lang } = useT();
  const { session, refresh } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { data, refresh: reload } = useApi<{ items: any[]; unread: number }>("/notifications", { poll: 10_000 });
  const ref = useRef<HTMLDivElement>(null);
  const { error } = useToast();
  const unread = data?.unread ?? session?.badges.notifications_unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && unread) {
      try {
        await post("/notifications/seen", {});
        reload();
        refresh();
      } catch (e) {
        error(e);
      }
    }
  };
  const go = (n: any) => {
    setOpen(false);
    if (n.task_key) router.push(`/tasks/${n.task_key}${n.comment_id ? `?comment=${n.comment_id}` : ""}`);
  };
  const dismissAll = async () => {
    try {
      await post("/notifications/dismiss", {});
      reload();
    } catch (e) {
      error(e);
    }
  };
  return (
    <div className="bell" ref={ref}>
      <button className="icon-btn" onClick={toggle} aria-label={t("notifications.title")} aria-expanded={open}>
        <Bell size={16} />
        {unread > 0 && <span className="dot" />}
      </button>
      {open && (
        <div className="bell-pop" role="dialog" aria-label={t("notifications.title")}>
          <div className="bell-head">
            <strong>{t("notifications.title")}</strong>
            {!!data?.items.length && (
              <button className="link small" onClick={dismissAll}>
                {t("notifications.dismiss_all")}
              </button>
            )}
          </div>
          <div className="bell-body">
            {!data?.items.length && <div className="empty-sm muted">{t("notifications.empty")}</div>}
            {data?.items.map((n) => (
              <button key={n.id} className={`bell-item${n.seen_at ? "" : " unseen"}`} onClick={() => go(n)}>
                <span className="small">{n.title}</span>
                <span className="muted tiny">{fmtTime(n.created_at, lang, session?.workspace.timezone)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ shell
const ADMIN_NAV = [
  { href: "/admin", key: "nav.admin", icon: LayoutDashboard },
  { href: "/projects", key: "nav.projects", icon: FolderKanban },
  { href: "/reviews", key: "nav.reviews", icon: MessageSquareText },
  { href: "/today", key: "nav.today", icon: Sun },
];
const USER_NAV = [
  { href: "/today", key: "nav.today", icon: Sun },
  { href: "/projects", key: "nav.projects", icon: FolderKanban },
  { href: "/my-work", key: "nav.my_work", icon: ListChecks },
  { href: "/reviews", key: "nav.reviews", icon: MessageSquareText },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { t, lang } = useT();
  const { session, refresh, isAdmin } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  const [drawer, setDrawer] = useState(false);
  const crumbCtx = useMemo(() => ({ crumbs, set: setCrumbs }), [crumbs]);
  const { toast } = useToast();

  useEffect(() => setDrawer(false), [pathname]);

  const setLang = async (l: "en" | "ar") => {
    try {
      await api("PATCH", "/me/preferences", { language: l });
      refresh();
    } catch {}
  };
  const signOut = async () => {
    await api("POST", "/auth/logout", {}).catch(() => null);
    router.replace("/login");
  };
  void toast;

  const nav = isAdmin ? ADMIN_NAV : USER_NAV;
  const isActive = (href: string) => pathname === href || (href !== "/today" && href !== "/admin" && pathname.startsWith(href));
  const me = session?.me;
  const ready = session?.badges.reviews_ready ?? 0;

  const sidebar = (
    <aside className={`sidebar${drawer ? " open" : ""}`} aria-label="Main">
      <div className="brand">
        <Logo />
        <div className="brand-name">{session?.workspace.name ?? "Sakinah Connect"}</div>
        <button className="icon-btn only-mobile" onClick={() => setDrawer(false)} aria-label={t("common.close")}>
          <X size={16} />
        </button>
      </div>
      <nav className="nav">
        {nav.map((n) => (
          <Link key={n.href} href={n.href} className={`nav-item${isActive(n.href) ? " active" : ""}`} aria-current={isActive(n.href) ? "page" : undefined}>
            <n.icon size={16} />
            <span className="grow">{t(n.key)}</span>
            {n.href === "/reviews" && ready > 0 && <span className="nav-badge" aria-label={t("nav.reviews_badge", { n: ready })}>{ready}</span>}
          </Link>
        ))}
      </nav>
      <div className="sidebar-foot">
        <Link href="/settings" className={`nav-item${isActive("/settings") ? " active" : ""}`}>
          <SettingsIcon size={16} />
          <span className="grow">{t("nav.settings")}</span>
        </Link>
        {me && (
          <div className="usercard">
            <Avatar name={me.display_name} size={30} owner={me.role === "super_admin"} />
            <div className="grow">
              <div className="small strong ellipsis">{me.display_name}</div>
              <div className="muted tiny">{t(`role.${me.role}`)}</div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <CrumbCtx.Provider value={crumbCtx}>
      <div className="shell">
        {sidebar}
        {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}
        <div className="main">
          <header className="header">
            <button className="icon-btn only-mobile" onClick={() => setDrawer(true)} aria-label={t("nav.menu")}>
              <MenuIcon size={16} />
            </button>
            <nav className="crumbs" aria-label="Breadcrumb">
              {crumbs.map((c, i) => (
                <span key={i} className="crumb">
                  {i > 0 && <ChevronRight size={12} className="flip" />}
                  {c.href && i < crumbs.length - 1 ? <Link href={c.href}>{c.label}</Link> : <span className={i === crumbs.length - 1 ? "strong" : ""}>{c.label}</span>}
                </span>
              ))}
            </nav>
            <SearchBox />
            <Menu
              label={t("language.label")}
              items={[
                { key: "en", label: "English", checked: lang === "en", onSelect: () => setLang("en") },
                { key: "ar", label: "العربية", checked: lang === "ar", onSelect: () => setLang("ar") },
              ]}
              trigger={
                <span className="lang-btn">
                  <Globe size={14} />
                  {lang.toUpperCase()}
                </span>
              }
            />
            <Bell_ />
            {me && (
              <Menu
                label={t("account.menu")}
                items={[
                  { key: "acct", label: t("settings.tab.account"), onSelect: () => router.push("/settings?tab=account") },
                  { key: "out", label: t("auth.sign_out"), icon: <LogOut size={13} />, onSelect: signOut },
                ]}
                trigger={
                  <span className="acct-btn">
                    <Avatar name={me.display_name} size={24} owner={me.role === "super_admin"} />
                    <span className="acct-name ellipsis">{me.display_name}</span>
                  </span>
                }
              />
            )}
          </header>
          <main className="content" id="content">
            {!session ? (
              <div className="center-fill">
                <Spinner size={20} />
              </div>
            ) : (
              children
            )}
          </main>
        </div>
        <TaskPanelHost />
      </div>
    </CrumbCtx.Provider>
  );
}
void get;
void invalidateAll;
void useSearchParams;
