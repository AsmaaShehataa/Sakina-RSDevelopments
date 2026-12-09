"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlarmClock, Bell, Building2, CalendarDays, CheckSquare, ChevronRight, FolderKanban, FolderLock, Globe, Hash, ListChecks, LogOut, Menu as MenuIcon, NotebookPen, Presentation, Search, Settings as SettingsIcon, Sparkles, Sun, Timer, User, Users, X } from "lucide-react";
import { useT } from "@/lib/client/i18n";
import { api, get, post, useApi, useDebounced, invalidateAll } from "@/lib/client/api";
import { Avatar, Menu, Spinner, StageChip } from "./ui";
import { useSession, useToast } from "./providers";
import { fmtTime } from "@/lib/shared/format";
import { notificationHref, notificationKindKey, notificationTitle } from "@/lib/client/notifications";
import { TaskPanelHost } from "./task-panel";

// ------------------------------------------------------------------ breadcrumbs
export type Crumb = { label: string; href?: string };
const CrumbCtx = createContext<{ crumbs: Crumb[]; set: (c: Crumb[]) => void }>({ crumbs: [], set: () => {} });
export function useCrumbSetter() {
  return useContext(CrumbCtx).set;
}
export function useCrumbs(crumbs: Crumb[]) {
  const { set } = useContext(CrumbCtx);
  const key = JSON.stringify(crumbs);
  useEffect(() => {
    set(crumbs);
    // Do not clear on unmount — nested surfaces (task panel) may replace crumbs;
    // the next page/effect sets the correct trail.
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
  const [mounted, setMounted] = useState(false);
  const { data, refresh: reload } = useApi<{ items: any[]; unread: number }>("/notifications", { poll: 10_000 });
  const ref = useRef<HTMLDivElement>(null);
  const { error } = useToast();
  const unread = data?.unread ?? session?.badges.notifications_unread ?? 0;
  const preview = (data?.items ?? []).slice(0, 8);

  useEffect(() => setMounted(true), []);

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

  const toggle = () => setOpen((v) => !v);

  const go = async (n: any) => {
    setOpen(false);
    try {
      if (!n.seen_at) {
        await post("/notifications/seen", { ids: [n.id] });
        reload();
        refresh();
      }
    } catch (e) {
      error(e);
    }
    router.push(notificationHref(n));
  };

  const dismissAll = async () => {
    try {
      await post("/notifications/dismiss", {});
      reload();
      refresh();
    } catch (e) {
      error(e);
    }
  };

  return (
    <div className="bell" ref={ref}>
      <button className="icon-btn" onClick={toggle} aria-label={t("notifications.title")} aria-expanded={open}>
        <Bell size={16} />
        {mounted && unread > 0 && <span className="dot" />}
      </button>
      {open && (
        <div className="bell-pop" role="dialog" aria-label={t("notifications.title")}>
          <div className="bell-head">
            <strong>{t("notifications.title")}</strong>
            <div className="row gap8">
              {!!data?.items.length && (
                <button className="link small" onClick={dismissAll}>
                  {t("notifications.dismiss_all")}
                </button>
              )}
            </div>
          </div>
          <div className="bell-body">
            {!preview.length && <div className="empty-sm muted">{t("notifications.empty")}</div>}
            {preview.map((n) => (
              <button key={n.id} type="button" className={`bell-item${n.seen_at ? "" : " unseen"}`} onClick={() => go(n)}>
                <div className="bell-item-top">
                  <span className="chip gray bell-kind">{t(`notifications.kind.${notificationKindKey(n.kind)}`)}</span>
                  {!n.seen_at && <span className="bell-unread-dot" aria-hidden />}
                </div>
                <span className="small bell-title">{notificationTitle(n, t)}</span>
                <span className="muted tiny">
                  {[n.actor_name, fmtTime(n.created_at, lang, session?.workspace.timezone)].filter(Boolean).join(" · ")}
                </span>
              </button>
            ))}
          </div>
          <div className="bell-foot">
            <Link href="/notifications" className="link small" onClick={() => setOpen(false)}>
              {t("notifications.view_all")}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ shell
const USER_NAV = [
  { href: "/today", key: "nav.today", icon: Sun },
  { href: "/sprints", key: "nav.sprints", icon: Timer },
  { href: "/projects", key: "nav.projects", icon: FolderKanban },
  { href: "/tasks", key: "nav.tasks", icon: CheckSquare },
  { href: "/departments", key: "nav.departments", icon: Building2 },
  { href: "/whiteboards", key: "nav.whiteboards", icon: Presentation },
  { href: "/my-work", key: "nav.my_work", icon: ListChecks },
];
// Super Admins use the same main nav (now including My Work). Admin tools live under Settings > Admin settings.
const ADMIN_NAV = USER_NAV;

const MY_SPACE_NAV = [
  { href: "/my-space/private-projects", key: "nav.private_projects", icon: FolderLock },
  { href: "/my-space/tasks", key: "nav.my_space_tasks", icon: CheckSquare },
  { href: "/my-space/notes", key: "nav.notes", icon: NotebookPen },
  { href: "/my-space/planning", key: "nav.planning", icon: CalendarDays },
];

/** Peer section (not under Sakinah's Workspace): Team Space → Teams Workflow. */
const TEAM_SPACE_NAV = [
  { href: "/team-space", key: "nav.teams_workflow", icon: Users },
  { href: "/team-space/sparks", key: "nav.sparks", icon: Sparkles },
  { href: "/team-space/channels", key: "nav.channels", icon: Hash },
];

const MY_TASKS_SUBNAV = [
  { href: "/my-space/tasks", key: "nav.my_space_assigned", icon: CheckSquare, exact: true },
  { href: "/my-space/today", key: "nav.my_space_today", icon: AlarmClock, exact: false },
  { href: "/my-space/tasks?focus=personal", key: "nav.my_space_personal", icon: User, exact: false },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { t, lang } = useT();
  const { session, refresh, isAdmin } = useSession();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  const [drawer, setDrawer] = useState(false);
  const crumbCtx = useMemo(() => ({ crumbs, set: setCrumbs }), [crumbs]);
  const { toast } = useToast();

  useEffect(() => setDrawer(false), [pathname]);

  // Session is loaded client-side; keep nav stable across SSR + first paint to avoid hydration mismatch.
  const [navReady, setNavReady] = useState(false);
  useEffect(() => setNavReady(true), []);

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

  const nav = navReady && session ? (isAdmin ? ADMIN_NAV : USER_NAV) : USER_NAV;
  const caps = session?.capabilities;
  // Until session loads, keep the admin label to avoid a first-paint flash for admins.
  const teamSpaceAdmin =
    !session ||
    !!(caps?.is_super_admin || (caps?.sprint_admin_ids?.length ?? 0) > 0 || (caps?.department_admin_ids?.length ?? 0) > 0);
  const isActive = (href: string) => pathname === href || (href !== "/today" && pathname.startsWith(href));
  // Team Space tabs: /team-space must not stay active on /team-space/sparks.
  const tsActive = (href: string) => pathname === href || (href !== "/team-space" && pathname.startsWith(href));
  const me = session?.me;
  const myTasksArea = pathname === "/my-space/tasks" || pathname.startsWith("/my-space/today");
  const focusPersonal = searchParams.get("focus") === "personal";

  const sidebar = (
    <aside id="app-sidebar" className={`sidebar${drawer ? " open" : ""}`} aria-label="Main">
      <div className="brand">
        <Logo />
        <div className="brand-name">{session?.workspace.name ?? "Sakinah Connect"}</div>
        <button className="icon-btn only-mobile" onClick={() => setDrawer(false)} aria-label={t("common.close")}>
          <X size={16} />
        </button>
      </div>
      <nav className="nav">
        <div className="nav-section">
          <div className="nav-workspace nav-section-heading">
            <span className="nav-workspace-label">{t("nav.sakinah_workspace")}</span>
          </div>
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className={`nav-item${isActive(n.href) ? " active" : ""}`} aria-current={isActive(n.href) ? "page" : undefined}>
              <n.icon size={16} />
              <span className="grow">{t(n.key)}</span>
            </Link>
          ))}
        </div>
        <div className="nav-section">
          <div className="nav-workspace nav-section-heading">
            <span className="nav-workspace-label">{t("nav.my_space")}</span>
          </div>
          {MY_SPACE_NAV.map((n) => {
            const isTasks = n.href === "/my-space/tasks";
            const parentActive = isTasks ? myTasksArea : isActive(n.href);
            return (
              <div key={n.href} className={isTasks ? "nav-group" : undefined}>
                <Link
                  href={n.href}
                  className={`nav-item${parentActive ? " active" : ""}`}
                  aria-current={pathname === n.href && !focusPersonal ? "page" : undefined}
                >
                  <n.icon size={16} />
                  <span className="grow">{t(n.key)}</span>
                </Link>
                {isTasks && myTasksArea ? (
                  <div className="nav-sub" role="group" aria-label={t("nav.my_space_tasks")}>
                    {MY_TASKS_SUBNAV.map((sub) => {
                      const subActive =
                        sub.href === "/my-space/today"
                          ? pathname.startsWith("/my-space/today")
                          : sub.href.includes("focus=personal")
                            ? pathname === "/my-space/tasks" && focusPersonal
                            : pathname === "/my-space/tasks" && !focusPersonal;
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          className={`nav-item nav-sub-item${subActive ? " active" : ""}`}
                          aria-current={subActive ? "page" : undefined}
                        >
                          <sub.icon size={14} />
                          <span className="grow">{t(sub.key)}</span>
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="nav-section">
          <div className="nav-workspace nav-section-heading">
            <span className="nav-workspace-label">{t("nav.team_space")}</span>
          </div>
          {TEAM_SPACE_NAV.map((n) => {
            const key = n.key === "nav.teams_workflow" && !teamSpaceAdmin ? "nav.member_workflow" : n.key;
            return (
            <Link
              key={n.href}
              href={n.href}
              className={`nav-item${tsActive(n.href) ? " active" : ""}`}
              aria-current={tsActive(n.href) ? "page" : undefined}
            >
              <n.icon size={16} />
              <span className="grow">{t(key)}</span>
            </Link>
            );
          })}
        </div>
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
            <button
              type="button"
              className="icon-btn only-mobile"
              onClick={() => setDrawer(true)}
              aria-label={t("nav.menu")}
              aria-expanded={drawer}
              aria-controls="app-sidebar"
            >
              <MenuIcon size={18} />
            </button>
            <div className="header-trail">
              <div className="header-brand">{session?.workspace.name ?? "Sakinah Connect"}</div>
              <nav className="crumbs" aria-label="Breadcrumb">
                {crumbs.map((c, i) => (
                  <span key={i} className="crumb">
                    {i > 0 && <ChevronRight size={12} className="flip" />}
                    {c.href && i < crumbs.length - 1 ? <Link href={c.href}>{c.label}</Link> : <span className={i === crumbs.length - 1 ? "strong" : ""}>{c.label}</span>}
                  </span>
                ))}
              </nav>
            </div>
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
                  { key: "acct", label: t("settings.tab.account"), onSelect: () => router.push("/settings?tab=general&section=account") },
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
