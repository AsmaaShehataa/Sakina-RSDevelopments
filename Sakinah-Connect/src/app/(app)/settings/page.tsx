"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Copy, Monitor, Moon, Plus, Sun } from "lucide-react";
import { api, ApiError, invalidateAll, newKey, patch, post, useApi } from "@/lib/client/api";
import { useT, type Lang } from "@/lib/client/i18n";
import { fmtTime } from "@/lib/shared/format";
import { useThemePref, type ThemePref } from "@/lib/client/theme";
import { resolveSettingsLocation, settingsHref, type AdminSection, type SettingsTab } from "@/lib/client/settings-nav";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { AdminOverview } from "@/components/admin-overview";
import { DepartmentsPanel } from "@/components/departments-panel";
import { Avatar, Chip, Empty, ErrorState, Field, Modal, Spinner, Tabs } from "@/components/ui";

// Settings = two top-level tabs:
//   General settings (everyone): Appearance (theme), Language, Account (password + notifications)
//   Admin settings (Super Admin only): Overview, Departments, Workspace, Members, Deleted items
// Deep links: /settings?tab=general&section=account, /settings?tab=admin&section=members, ...
// Legacy /settings?tab=workspace|members|deleted|account still land in the right place (see settings-nav.ts).
export default function SettingsPage() {
  const { t } = useT();
  const sp = useSearchParams();
  const router = useRouter();
  const { isAdmin } = useSession();
  const { tab, section } = resolveSettingsLocation(sp.get("tab"), sp.get("section"), isAdmin);
  useCrumbs([{ label: t("nav.settings") }]);

  const go = (nextTab: SettingsTab, nextSection?: string) => router.replace(settingsHref(nextTab, nextSection), { scroll: false });

  const tabs: { id: SettingsTab; label: string }[] = [{ id: "general", label: t("stg.tab.general") }];
  if (isAdmin) tabs.push({ id: "admin", label: t("stg.tab.admin") });

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head">
        <h1>{t("nav.settings")}</h1>
      </div>
      <Tabs label={t("nav.settings")} value={tab} onChange={(v) => go(v)} tabs={tabs} />
      {tab === "general" && <GeneralSettings focus={section} />}
      {tab === "admin" && isAdmin && <AdminSettings section={section as AdminSection} onSection={(s) => go("admin", s)} />}
    </div>
  );
}

function GeneralSettings({ focus }: { focus: string }) {
  useEffect(() => {
    if (focus) document.getElementById(`settings-${focus}`)?.scrollIntoView({ block: "start" });
  }, [focus]);
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 520 }}>
      <AppearanceCard />
      <LanguageCard />
      <AccountTab />
    </div>
  );
}

function AppearanceCard() {
  const { t } = useT();
  const [pref, setPref] = useThemePref();
  const options: { id: ThemePref; icon: typeof Sun }[] = [
    { id: "light", icon: Sun },
    { id: "dark", icon: Moon },
    { id: "system", icon: Monitor },
  ];
  return (
    <section id="settings-appearance" className="card">
      <strong style={{ display: "block", marginBottom: 4 }}>{t("stg.appearance")}</strong>
      <p className="muted small" style={{ marginTop: 0, marginBottom: 12 }}>
        {t("stg.appearance_hint")}
      </p>
      <div className="row gap8" role="radiogroup" aria-label={t("stg.appearance")} style={{ flexWrap: "wrap" }}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={pref === o.id}
            className={`btn${pref === o.id ? " primary" : ""}`}
            onClick={() => setPref(o.id)}
          >
            <o.icon size={14} /> {t(`stg.theme.${o.id}`)}
          </button>
        ))}
      </div>
    </section>
  );
}

function LanguageCard() {
  const { t, lang, setLang } = useT();
  const { refresh } = useSession();
  const { error } = useToast();
  const choose = async (l: Lang) => {
    if (l === lang) return;
    try {
      // Same preference call the header language menu uses.
      await api("PATCH", "/me/preferences", { language: l });
      setLang(l);
      refresh();
    } catch (err) {
      error(err);
    }
  };
  return (
    <section id="settings-language" className="card">
      <strong style={{ display: "block", marginBottom: 4 }}>{t("stg.language")}</strong>
      <p className="muted small" style={{ marginTop: 0, marginBottom: 12 }}>
        {t("stg.language_hint")}
      </p>
      <div className="row gap8" role="radiogroup" aria-label={t("stg.language")}>
        {(
          [
            { id: "en", label: "English" },
            { id: "ar", label: "العربية" },
          ] as { id: Lang; label: string }[]
        ).map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={lang === o.id} className={`btn${lang === o.id ? " primary" : ""}`} onClick={() => choose(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}

function AdminSettings({ section, onSection }: { section: AdminSection; onSection: (s: AdminSection) => void }) {
  const { t } = useT();
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="muted small">{t("stg.admin_hint")}</div>
      <Tabs
        label={t("stg.tab.admin")}
        value={section}
        onChange={onSection}
        tabs={[
          { id: "overview", label: t("stg.section.overview") },
          { id: "departments", label: t("departments.title") },
          { id: "workspace", label: t("settings.tab.workspace") },
          { id: "members", label: t("settings.tab.members") },
          { id: "deleted", label: t("settings.tab.deleted") },
        ]}
      />
      {section === "overview" && <AdminOverview />}
      {section === "departments" && <DepartmentsPanel />}
      {section === "workspace" && <WorkspaceTab />}
      {section === "members" && <MembersTab />}
      {section === "deleted" && <DeletedTab />}
    </div>
  );
}

function WorkspaceTab() {
  const { t } = useT();
  const { session, refresh } = useSession();
  const { error, toast } = useToast();
  const ws = session?.workspace;
  const [name, setName] = useState(ws?.name ?? "");
  const [company, setCompany] = useState(ws?.company_name ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ws) {
      setName(ws.name);
      setCompany(ws.company_name);
    }
  }, [ws]);

  if (!ws) return <Spinner />;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await patch("/workspace", { expected_version: ws.version, name: name.trim(), company_name: company.trim() });
      toast(t("common.saved"), "success");
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" style={{ maxWidth: 480 }} onSubmit={save}>
      <Field label={t("settings.workspace_name")} required>
        <input value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Field label={t("settings.company_name")} required>
        <input value={company} onChange={(e) => setCompany(e.target.value)} required />
      </Field>
      <div className="muted small" style={{ marginBottom: 12 }}>
        {t("settings.timezone")}: {ws.timezone} · {ws.date_format} · {ws.time_format}
      </div>
      <button className="btn primary" type="submit" disabled={busy}>
        {busy ? <Spinner /> : null}
        {t("common.save")}
      </button>
    </form>
  );
}

function MembersTab() {
  const { t, lang } = useT();
  const { session, refresh, isOwner, isAdmin } = useSession();
  const { error, toast } = useToast();
  const confirm = useConfirm();
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"employee" | "manager" | "super_admin">("employee");
  const [busy, setBusy] = useState(false);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const tz = session?.workspace.timezone ?? "Africa/Cairo";
  const members = session?.members ?? [];

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await post(
        "/members",
        { display_name: name.trim(), email: email.trim() || null, role: isOwner ? role : "employee" },
        newKey(),
      );
      toast(t("settings.member_added"), "success");
      setAddOpen(false);
      setName("");
      setEmail("");
      setRole("employee");
      refresh();
      invalidateAll();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const changeRole = async (m: any, next: "employee" | "manager" | "super_admin") => {
    try {
      await patch(`/members/${m.id}`, { expected_version: m.version, role: next });
      toast(t("settings.role_updated"), "success");
      refresh();
      invalidateAll();
    } catch (err) {
      error(err);
    }
  };

  const accessLink = async (id: string, kind: "activation" | "reset") => {
    try {
      const r = await post<{ url: string }>(`/members/${id}/access-link`, { kind }, newKey());
      setLinkUrl(r.url);
      toast(t("settings.link_ready"), "success");
    } catch (err) {
      error(err);
    }
  };

  const setState = async (m: any, state: "active" | "inactive") => {
    const ok = await confirm({
      title: state === "inactive" ? t("settings.deactivate") : t("settings.reactivate"),
      message: state === "inactive" ? t("settings.deactivate_hint", { name: m.display_name }) : t("settings.reactivate_hint", { name: m.display_name }),
      danger: state === "inactive",
    });
    if (!ok) return;
    try {
      await patch(`/members/${m.id}`, { expected_version: m.version, state });
      refresh();
    } catch (err) {
      error(err);
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="card">
        <div className="row gap8" style={{ marginBottom: 12 }}>
          <strong className="grow">{t("settings.members")}</strong>
          {isAdmin && (
            <button className="btn primary" type="button" onClick={() => setAddOpen(true)}>
              <Plus size={14} /> {t("settings.add_member")}
            </button>
          )}
        </div>
        {members.map((m) => (
          <div key={m.id} className="task-row" style={{ alignItems: "flex-start" }}>
            <Avatar name={m.display_name} size={32} owner={m.role === "super_admin"} />
            <div className="grow">
              <div className="row gap8">
                <strong className="small">{m.display_name}</strong>
                <Chip tone={m.role === "super_admin" ? "lime" : m.role === "manager" ? "blue" : "gray"}>{t(`role.${m.role}`)}</Chip>
                <Chip tone={m.state === "active" ? "green" : m.state === "pending" ? "amber" : "red"}>{t(`member.${m.state}`)}</Chip>
              </div>
              <div className="muted tiny">{m.email || t("settings.no_email")}</div>
              {m.last_login_at && <div className="muted tiny">{t("settings.last_login")}: {fmtTime(m.last_login_at, lang, tz)}</div>}
            </div>
            {!m.is_protected && isAdmin && (
              <div className="row gap8">
                {isOwner && (
                  <select
                    style={{ width: "auto" }}
                    value={m.role}
                    aria-label={t("settings.change_role")}
                    onChange={(e) => changeRole(m, e.target.value as "employee" | "manager" | "super_admin")}
                  >
                    <option value="employee">{t("role.employee")}</option>
                    <option value="manager">{t("role.manager")}</option>
                    <option value="super_admin">{t("role.super_admin")}</option>
                  </select>
                )}
                {m.state === "pending" && (
                  <button className="btn" type="button" onClick={() => accessLink(m.id, "activation")}>
                    {t("settings.create_activation")}
                  </button>
                )}
                {m.state === "active" && (
                  <>
                    <button className="btn" type="button" onClick={() => accessLink(m.id, "reset")}>
                      {t("settings.reset_access")}
                    </button>
                    <button className="btn danger" type="button" onClick={() => setState(m, "inactive")}>
                      {t("settings.deactivate")}
                    </button>
                  </>
                )}
                {m.state === "inactive" && (
                  <button className="btn" type="button" onClick={() => setState(m, "active")}>
                    {t("settings.reactivate")}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </section>

      <section className="card">
        <strong style={{ display: "block", marginBottom: 8 }}>{t("settings.account_access")}</strong>
        <p className="muted small" style={{ margin: 0 }}>
          {t("settings.account_access_hint")}
        </p>
      </section>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={t("settings.add_member")} small>
        <form onSubmit={add}>
          <Field label={t("settings.display_name")} required>
            <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </Field>
          <Field label={t("auth.email")} hint={t("settings.email_hint")}>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {isOwner && (
            <Field label={t("settings.role")} required>
              <select value={role} onChange={(e) => setRole(e.target.value as "employee" | "manager" | "super_admin")}>
                <option value="employee">{t("role.employee")}</option>
                <option value="manager">{t("role.manager")}</option>
                <option value="super_admin">{t("role.super_admin")}</option>
              </select>
            </Field>
          )}
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setAddOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !name.trim()}>
              {busy ? <Spinner /> : null}
              {t("common.create")}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={!!linkUrl} onClose={() => setLinkUrl(null)} title={t("settings.link_ready")} small>
        <p className="muted small">{t("settings.link_hint")}</p>
        <div className="row gap8">
          <input className="grow" readOnly value={linkUrl ?? ""} onFocus={(e) => e.target.select()} />
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (linkUrl) {
                await navigator.clipboard.writeText(linkUrl);
                toast(t("settings.copied"), "success");
              }
            }}
          >
            <Copy size={14} /> {t("common.copy")}
          </button>
        </div>
      </Modal>
    </div>
  );
}

function AccountTab() {
  const { t } = useT();
  const { session, refresh } = useSession();
  const { error, toast } = useToast();
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const prefs = session?.me.preferences?.notifications ?? {};

  const savePw = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 10) {
      toast(t("auth.password_short"), "error");
      return;
    }
    setBusy(true);
    try {
      await post("/me/password", { current_password: cur, password: pw });
      toast(t("settings.password_updated"), "success");
      setCur("");
      setPw("");
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const setNotif = async (key: string, value: boolean) => {
    try {
      await patch("/me/preferences", { notifications: { ...prefs, [key]: value } });
      refresh();
    } catch (err) {
      error(err);
    }
  };

  return (
    <div id="settings-account" className="stack" style={{ gap: 16 }}>
      <strong className="small muted">{t("stg.account")}</strong>
      <form className="card" onSubmit={savePw}>
        <strong style={{ display: "block", marginBottom: 12 }}>{t("settings.change_password")}</strong>
        <Field label={t("settings.current_password")} required>
          <input type="password" value={cur} onChange={(e) => setCur(e.target.value)} required autoComplete="current-password" />
        </Field>
        <Field label={t("auth.new_password")} required>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="new-password" />
        </Field>
        <button className="btn primary" type="submit" disabled={busy || !cur || !pw}>
          {busy ? <Spinner /> : null}
          {t("auth.save_password")}
        </button>
      </form>

      <div className="card">
        <strong style={{ display: "block", marginBottom: 12 }}>{t("settings.notifications")}</strong>
        {(["assigned", "review", "comments", "blockers", "events"] as const).map((k) => (
          <label key={k} className="row gap8" style={{ marginBottom: 8 }}>
            <input type="checkbox" checked={prefs[k] !== false} onChange={(e) => setNotif(k, e.target.checked)} />
            <span className="small">{t(`settings.notif.${k}`)}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function DeletedTab() {
  const { t, lang } = useT();
  const { session } = useSession();
  const { error, toast } = useToast();
  const confirm = useConfirm();
  const { data, error: err, loading, refresh } = useApi<{ items: any[] }>("/deleted");
  const tz = session?.workspace.timezone ?? "Africa/Cairo";

  const restore = async (item: any) => {
    const ok = await confirm({ title: t("common.restore"), message: t("settings.restore_hint", { name: item.name || item.key }) });
    if (!ok) return;
    try {
      await post("/deleted/restore", { kind: item.kind, id: item.id, restore_parents: true }, newKey());
      toast(t("settings.restored"), "success");
      refresh();
      invalidateAll();
    } catch (e) {
      error(e);
    }
  };

  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner />
      </div>
    );
  }
  if (err) return <ErrorState message={err.message} onRetry={refresh} />;

  return (
    <div className="card">
      {!data?.items.length && <Empty title={t("settings.deleted_empty")} />}
      {data?.items.map((item) => (
        <div key={`${item.kind}-${item.id}`} className="task-row">
          <Chip tone="gray">{item.kind}</Chip>
          <span className="grow ellipsis">
            {item.key ? `${item.key} · ` : ""}
            {item.name}
          </span>
          <span className="muted tiny">{item.parent_label}</span>
          <span className="muted tiny">{fmtTime(item.deleted_at, lang, tz)}</span>
          <button className="btn" type="button" onClick={() => restore(item)}>
            {t("common.restore")}
          </button>
        </div>
      ))}
    </div>
  );
}
