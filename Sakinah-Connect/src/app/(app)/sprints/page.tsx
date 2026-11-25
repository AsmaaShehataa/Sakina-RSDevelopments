"use client";
import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Footprints, Pencil, Plus, Settings2, Trash2, X } from "lucide-react";
import { useApi, get, post, patch, del, newKey, ApiError } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useSession, useToast, useConfirm } from "@/components/providers";
import { Empty, ErrorState, Field, Modal, Spinner } from "@/components/ui";
import { fmtDate } from "@/lib/shared/format";
import { DEFAULT_SPRINT_DAYS } from "@/lib/shared/constants";

type Sprint = {
  id: string;
  name: string;
  status: "planning" | "current" | "closed";
  starts_on: string | null;
  ends_on: string | null;
  project_total: number;
  task_total: number;
  task_done: number;
  completion_pct: number;
  managing_department_name?: string;
};

type DeptOption = { id: string; name: string; archived_at?: string | null; member_count?: number };
type RosterMember = { id: string; display_name: string; email?: string; department_names?: string };

type SprintConfig = {
  durationWeeks: 1 | 2 | 3 | 4;
  startOn: "monday" | "sunday" | "any";
  incomplete: "next" | "backlog" | "keep";
};

const CONFIG_KEY = "sakinah.sprintConfig";
const DEFAULT_CONFIG: SprintConfig = { durationWeeks: 2, startOn: "monday", incomplete: "next" };

function loadConfig(): SprintConfig {
  if (typeof window === "undefined") return DEFAULT_CONFIG;
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function saveConfig(cfg: SprintConfig) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDaysISO(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function nextWeekday(fromISO: string, weekday: 0 | 1) {
  const [y, m, d] = fromISO.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  while (dt.getUTCDay() !== weekday) dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

function StatusBadge({ status, label }: { status: Sprint["status"]; label: string }) {
  return (
    <span className={`sprint-status-badge ${status}`}>
      <span className="sprint-status-dot" aria-hidden />
      {label}
    </span>
  );
}

export default function SprintsPage() {
  const { t } = useT();
  const { session, isOwner } = useSession();
  const router = useRouter();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  useCrumbs([{ label: t("sprints.title") }]);
  const { data, error: err, loading, refresh } = useApi<{ items: Sprint[] }>("/sprints");
  const { data: depts } = useApi<{ items: DeptOption[] }>(isOwner ? "/departments" : null);
  const [filter, setFilter] = useState<"all" | "planning" | "current" | "closed">("all");
  const [configOpen, setConfigOpen] = useState(false);
  const [config, setConfig] = useState<SprintConfig>(DEFAULT_CONFIG);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [includedDeptIds, setIncludedDeptIds] = useState<string[]>([]);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [adminIds, setAdminIds] = useState<string[]>([]);
  const [status, setStatus] = useState<"planning" | "current" | "closed">("planning");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [busy, setBusy] = useState(false);
  const seeding = useRef(false);

  useEffect(() => {
    setConfig(loadConfig());
  }, []);

  useEffect(() => {
    if (session && !session.me) router.replace("/login");
  }, [session, router]);

  // Create mode: load roster and select everyone when departments change.
  useEffect(() => {
    if (!open || editId || seeding.current) return;
    if (!includedDeptIds.length) {
      setRoster([]);
      setMemberIds([]);
      setAdminIds([]);
      setRosterLoading(false);
      return;
    }
    let cancelled = false;
    setRosterLoading(true);
    const idsKey = includedDeptIds.join(",");
    get<{ items: RosterMember[] }>(`/departments/members?ids=${encodeURIComponent(idsKey)}`)
      .then((res) => {
        if (cancelled) return;
        const items = res.items ?? [];
        setRoster(items);
        const ids = items.map((m) => m.id);
        setMemberIds(ids);
        setAdminIds((prev) => prev.filter((id) => ids.includes(id)));
      })
      .catch((err) => {
        if (!cancelled) error(err);
      })
      .finally(() => {
        if (!cancelled) setRosterLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, editId, includedDeptIds.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeDepts = useMemo(
    () => (depts?.items ?? []).filter((d) => !d.archived_at),
    [depts?.items],
  );

  const selectableMembers = useMemo(() => {
    const set = new Set(memberIds);
    return roster.filter((m) => set.has(m.id));
  }, [roster, memberIds]);

  const items = useMemo(() => {
    const list = data?.items ?? [];
    if (filter === "all") return list;
    return list.filter((s) => s.status === filter);
  }, [data?.items, filter]);

  const current = useMemo(() => (data?.items ?? []).find((s) => s.status === "current"), [data?.items]);
  const currentConflict = useMemo(() => {
    if (status !== "current" || !current) return null;
    if (editId && current.id === editId) return null;
    return current;
  }, [status, current, editId]);
  const nextHint = useMemo(() => {
    const base = current?.ends_on || todayISO();
    if (config.startOn === "monday") return nextWeekday(base, 1);
    if (config.startOn === "sunday") return nextWeekday(base, 0);
    return addDaysISO(base, 1);
  }, [current?.ends_on, config.startOn]);

  const updateConfig = (patch: Partial<SprintConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    saveConfig(next);
  };

  const toggleId = (list: string[], id: string, on: boolean) =>
    on ? (list.includes(id) ? list : [...list, id]) : list.filter((x) => x !== id);

  const resetForm = () => {
    setEditId(null);
    setName("");
    setIncludedDeptIds([]);
    setRoster([]);
    setMemberIds([]);
    setAdminIds([]);
    setStatus("planning");
    setStartsOn("");
    setEndsOn("");
    seeding.current = false;
  };

  const suggestedDates = (cfg: SprintConfig = config) => {
    const base = current?.ends_on ? addDaysISO(String(current.ends_on).slice(0, 10), 1) : todayISO();
    let start = base;
    if (cfg.startOn === "monday" && new Date(`${start}T12:00:00Z`).getUTCDay() !== 1) start = nextWeekday(addDaysISO(start, -1), 1);
    if (cfg.startOn === "sunday" && new Date(`${start}T12:00:00Z`).getUTCDay() !== 0) start = nextWeekday(addDaysISO(start, -1), 0);
    const end = addDaysISO(start, cfg.durationWeeks * 7 - 1);
    return { start, end };
  };

  const openCreate = () => {
    resetForm();
    const { start, end } = suggestedDates();
    setStartsOn(start);
    setEndsOn(end);
    setOpen(true);
  };

  const loadRosterForDepts = async (deptIds: string[], preferMembers?: string[], preferAdmins?: string[]) => {
    if (!deptIds.length) {
      setRoster([]);
      setMemberIds([]);
      setAdminIds([]);
      return;
    }
    setRosterLoading(true);
    try {
      const res = await get<{ items: RosterMember[] }>(
        `/departments/members?ids=${encodeURIComponent(deptIds.join(","))}`,
      );
      const items = res.items ?? [];
      setRoster(items);
      const allowed = new Set(items.map((m) => m.id));
      if (preferMembers?.length) {
        const kept = preferMembers.filter((id) => allowed.has(id));
        setMemberIds(kept.length ? kept : items.map((m) => m.id));
      } else {
        setMemberIds(items.map((m) => m.id));
      }
      if (preferAdmins?.length) {
        setAdminIds(preferAdmins.filter((id) => allowed.has(id)));
      } else {
        setAdminIds((prev) => prev.filter((id) => allowed.has(id)));
      }
    } catch (err) {
      error(err);
    } finally {
      setRosterLoading(false);
    }
  };

  const openEdit = async (s: Sprint) => {
    seeding.current = true;
    setEditId(s.id);
    setOpen(true);
    setBusy(true);
    try {
      const detail = await get<{
        sprint: Sprint;
        members: { id: string }[];
        admins: { id: string }[];
        participating_departments: { id: string; name: string }[];
      }>(`/sprints/${s.id}`);
      const deptIds = (detail.participating_departments ?? []).map((d) => d.id);
      setName(detail.sprint.name);
      setStatus(detail.sprint.status);
      setStartsOn(detail.sprint.starts_on ? String(detail.sprint.starts_on).slice(0, 10) : "");
      setEndsOn(detail.sprint.ends_on ? String(detail.sprint.ends_on).slice(0, 10) : "");
      setIncludedDeptIds(deptIds);
      await loadRosterForDepts(
        deptIds,
        (detail.members ?? []).map((m) => m.id),
        (detail.admins ?? []).map((a) => a.id),
      );
    } catch (err) {
      error(err);
      setOpen(false);
      resetForm();
    } finally {
      seeding.current = false;
      setBusy(false);
    }
  };

  const onToggleDepartment = async (deptId: string, on: boolean) => {
    const next = toggleId(includedDeptIds, deptId, on);
    setIncludedDeptIds(next);
    if (editId) {
      await loadRosterForDepts(next, memberIds, adminIds);
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!includedDeptIds.length || !adminIds.length || !memberIds.length) return;
    if (currentConflict) {
      toast(t("sprints.one_current_exists", { name: currentConflict.name }), "error");
      return;
    }
    setBusy(true);
    try {
      if (editId) {
        await patch(`/sprints/${editId}`, {
          name: name.trim(),
          included_department_ids: includedDeptIds,
          member_ids: memberIds,
          admin_ids: adminIds,
          status,
          starts_on: startsOn || null,
          ends_on: endsOn || null,
        });
        toast(t("sprints.saved"), "success");
        setOpen(false);
        resetForm();
        refresh();
      } else {
        if (!startsOn || !endsOn) return;
        await post(
          "/sprints",
          {
            name: name.trim(),
            included_department_ids: includedDeptIds,
            member_ids: memberIds,
            admin_ids: adminIds,
            status,
            starts_on: startsOn,
            ends_on: endsOn,
          },
          newKey(),
        );
        toast(t("sprints.created"), "success");
        setOpen(false);
        resetForm();
        refresh();
      }
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: Sprint) => {
    const ok = await confirm({
      title: t("sprints.delete"),
      message: t("sprints.delete_confirm", { name: s.name }),
      confirmLabel: t("sprints.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/sprints/${s.id}?confirm=true`);
      toast(t("sprints.deleted"), "success");
      refresh();
    } catch (err) {
      const ae = err as ApiError;
      if (ae.code === "confirmation_required") {
        const again = await confirm({
          title: t("sprints.delete"),
          message: ae.message,
          confirmLabel: t("sprints.delete"),
          danger: true,
        });
        if (again) {
          try {
            await del(`/sprints/${s.id}?confirm=true`);
            toast(t("sprints.deleted"), "success");
            refresh();
          } catch (e2) {
            error(e2);
          }
        }
      } else {
        error(err);
      }
    } finally {
      setBusy(false);
    }
  };

  const datesOk = !!startsOn && !!endsOn && endsOn >= startsOn;
  const canSubmit =
    !!name.trim() &&
    includedDeptIds.length > 0 &&
    adminIds.length > 0 &&
    memberIds.length > 0 &&
    datesOk &&
    !currentConflict;
  const editing = !!editId;

  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (err) return <ErrorState message={err.message} onRetry={refresh} />;

  return (
    <div className={`page sprint-board${configOpen ? " has-config" : ""}`}>
      <div className="sprint-board-main stack" style={{ gap: 14 }}>
        <div className="page-head row gap8">
          <div className="grow">
            <h1>{t("sprints.title")}</h1>
            <div className="page-sub">{t("sprints.subtitle")}</div>
          </div>
          {isOwner && (
            <button type="button" className="btn" onClick={() => setConfigOpen((v) => !v)} aria-pressed={configOpen}>
              <Settings2 size={14} /> {t("sprints.configure")}
            </button>
          )}
          {isOwner && (
            <button type="button" className="btn primary" onClick={openCreate}>
              <Plus size={14} /> {t("sprints.new")}
            </button>
          )}
        </div>

        <div className="sprint-toolbar">
          <div className="sprint-filter-tabs">
            {(["all", "current", "planning", "closed"] as const).map((f) => (
              <button key={f} type="button" className={`chip-btn${filter === f ? " active" : ""}`} onClick={() => setFilter(f)}>
                {f === "all" ? t("sprints.filter.all") : t(`sprints.status.${f}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="panel sprint-table-wrap">
          <table className="table sprint-table">
            <thead>
              <tr>
                <th>{t("sprints.col.name")}</th>
                <th>{t("sprints.col.status")}</th>
                <th>{t("sprints.col.dates")}</th>
                <th>{t("sprints.managing_department")}</th>
                <th>{t("progress.label")}</th>
                {isOwner && <th className="sprint-cell-actions">{t("common.actions")}</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id} className="sprint-row" onClick={() => router.push(`/sprints/${s.id}`)}>
                  <td>
                    <Link href={`/sprints/${s.id}`} className="sprint-name-link" onClick={(e) => e.stopPropagation()}>
                      <Footprints size={14} className="muted" />
                      <strong>{s.name}</strong>
                    </Link>
                  </td>
                  <td>
                    <StatusBadge status={s.status} label={t(`sprints.status.${s.status}`)} />
                  </td>
                  <td className="muted small sprint-cell-dates">
                    {s.starts_on || s.ends_on
                      ? `${s.starts_on ? fmtDate(s.starts_on) : "–"} → ${s.ends_on ? fmtDate(s.ends_on) : "–"}`
                      : t("sprints.no_dates")}
                  </td>
                  <td className="muted small sprint-cell-dept">{s.managing_department_name || "—"}</td>
                  <td
                    className="muted small sprint-cell-progress"
                    title={t("sprints.card_counts", { projects: s.project_total, tasks: s.task_total, pct: s.completion_pct })}
                  >
                    <span className="sprint-progress-line">
                      {t("sprints.card_counts", { projects: s.project_total, tasks: s.task_total, pct: s.completion_pct })}
                    </span>
                  </td>
                  {isOwner && (
                    <td className="sprint-cell-actions" onClick={(e) => e.stopPropagation()}>
                      <div className="sprint-row-actions">
                        <button
                          type="button"
                          className="btn"
                          disabled={busy}
                          title={t("sprints.edit")}
                          aria-label={t("sprints.edit")}
                          onClick={() => openEdit(s)}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn danger"
                          disabled={busy}
                          title={t("sprints.delete")}
                          aria-label={t("sprints.delete")}
                          onClick={() => remove(s)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!items.length && (
            <Empty
              title={t("sprints.none")}
              action={
                isOwner ? (
                  <button type="button" className="btn primary" onClick={openCreate}>
                    <Plus size={14} /> {t("sprints.new")}
                  </button>
                ) : undefined
              }
            />
          )}
          {isOwner && !!items.length && (
            <button type="button" className="sprint-new-row" onClick={openCreate}>
              <Plus size={14} /> {t("common.create")}
            </button>
          )}
        </div>
      </div>

      {configOpen && (
        <aside className="sprint-config panel" aria-label={t("sprints.configure")}>
          <div className="row gap8" style={{ marginBottom: 12 }}>
            <strong className="grow">{t("sprints.configure")}</strong>
            <button type="button" className="btn" onClick={() => setConfigOpen(false)} aria-label={t("common.close")}>
              <X size={14} />
            </button>
          </div>
          <div className="sprint-config-hint">
            {t("sprints.next_starts_in", {
              days: config.durationWeeks * 7,
              date: fmtDate(nextHint),
            })}
          </div>
          <div className="sprint-config-list">
            <label className="sprint-config-row">
              <span>{t("sprints.config.duration")}</span>
              <select
                value={config.durationWeeks}
                onChange={(e) => updateConfig({ durationWeeks: Number(e.target.value) as SprintConfig["durationWeeks"] })}
              >
                <option value={1}>{t("sprints.config.weeks", { n: 1 })}</option>
                <option value={2}>{t("sprints.config.weeks", { n: 2 })}</option>
                <option value={3}>{t("sprints.config.weeks", { n: 3 })}</option>
                <option value={4}>{t("sprints.config.weeks", { n: 4 })}</option>
              </select>
            </label>
            <label className="sprint-config-row">
              <span>{t("sprints.config.start_on")}</span>
              <select value={config.startOn} onChange={(e) => updateConfig({ startOn: e.target.value as SprintConfig["startOn"] })}>
                <option value="monday">{t("sprints.config.monday")}</option>
                <option value="sunday">{t("sprints.config.sunday")}</option>
                <option value="any">{t("sprints.config.any_day")}</option>
              </select>
            </label>
            <label className="sprint-config-row">
              <span>{t("sprints.incomplete_dest")}</span>
              <select
                value={config.incomplete}
                onChange={(e) => updateConfig({ incomplete: e.target.value as SprintConfig["incomplete"] })}
              >
                <option value="next">{t("sprints.incomplete.next")}</option>
                <option value="backlog">{t("sprints.incomplete.backlog")}</option>
                <option value="keep">{t("sprints.incomplete.keep")}</option>
              </select>
            </label>
          </div>
          <p className="muted tiny" style={{ marginTop: 14 }}>
            {t("sprints.config.hint", { days: DEFAULT_SPRINT_DAYS })}
          </p>
        </aside>
      )}

      <Modal
        open={open}
        title={editing ? t("sprints.edit") : t("sprints.new")}
        onClose={() => {
          setOpen(false);
          resetForm();
        }}
      >
        <form className="stack" style={{ gap: 12 }} onSubmit={save}>
          <Field label={t("sprints.name")} required>
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={160} autoFocus />
          </Field>

          <div className="sprint-date-row">
            <Field label={t("sprints.starts")} required>
              <input
                type="date"
                value={startsOn}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartsOn(next);
                  if (next && (!endsOn || endsOn < next)) {
                    setEndsOn(addDaysISO(next, config.durationWeeks * 7 - 1));
                  }
                }}
                required
              />
            </Field>
            <Field label={t("sprints.ends")} required>
              <input type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} required min={startsOn || undefined} />
            </Field>
          </div>
          <p className="muted tiny">{t("sprints.deadline_hint")}</p>
          {startsOn && endsOn && endsOn < startsOn && (
            <p className="muted tiny" style={{ color: "var(--danger, #b42318)" }}>
              {t("sprints.ends_before_starts")}
            </p>
          )}

          <Field label={t("sprints.included_departments")} required hint={t("sprints.included_departments_hint")}>
            <div className="sprint-pick-list">
              {activeDepts.map((d) => {
                const checked = includedDeptIds.includes(d.id);
                return (
                  <label key={d.id} className="sprint-pick-row">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => onToggleDepartment(d.id, e.target.checked)}
                    />
                    <span className="grow">{d.name}</span>
                    {typeof d.member_count === "number" && (
                      <span className="muted tiny">{t("sprints.dept_member_count", { n: d.member_count })}</span>
                    )}
                  </label>
                );
              })}
              {!activeDepts.length && <p className="muted tiny">{t("sprints.no_departments")}</p>}
            </div>
          </Field>

          <Field label={t("sprints.members")} required hint={t("sprints.members_from_depts_hint")}>
            {!includedDeptIds.length ? (
              <p className="muted tiny">{t("sprints.pick_departments_first")}</p>
            ) : rosterLoading && !roster.length ? (
              <div className="row gap8">
                <Spinner size={14} /> <span className="muted tiny">{t("common.loading")}</span>
              </div>
            ) : !roster.length ? (
              <p className="muted tiny">{t("sprints.no_members_in_depts")}</p>
            ) : (
              <div className="sprint-pick-list">
                {roster.map((m) => {
                  const checked = memberIds.includes(m.id);
                  return (
                    <label key={m.id} className="sprint-pick-row">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setMemberIds((prev) => toggleId(prev, m.id, on));
                          if (!on) setAdminIds((prev) => prev.filter((id) => id !== m.id));
                        }}
                      />
                      <span className="grow">
                        {m.display_name}
                        {m.department_names ? <span className="muted tiny"> · {m.department_names}</span> : null}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </Field>

          <Field label={t("sprints.sprint_admin")} required hint={t("sprints.sprint_admin_hint")}>
            {!memberIds.length ? (
              <p className="muted tiny">{t("sprints.pick_members_first")}</p>
            ) : (
              <div className="sprint-pick-list">
                {selectableMembers.map((m) => {
                  const checked = adminIds.includes(m.id);
                  return (
                    <label key={m.id} className="sprint-pick-row">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => setAdminIds((prev) => toggleId(prev, m.id, e.target.checked))}
                      />
                      <span>{m.display_name}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </Field>

          <Field label={t("sprints.type")} required>
            <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} required>
              <option value="planning">{t("sprints.status.planning")}</option>
              <option value="current">{t("sprints.status.current")}</option>
              <option value="closed">{t("sprints.status.closed")}</option>
            </select>
          </Field>
          {currentConflict ? (
            <div className="stack" style={{ gap: 8 }}>
              <p className="muted tiny" style={{ color: "var(--danger, #b42318)", margin: 0 }}>
                {t("sprints.one_current_exists", { name: currentConflict.name })}
              </p>
              <p className="muted tiny" style={{ margin: 0 }}>
                {editing ? t("sprints.one_current_choose_edit") : t("sprints.one_current_choose")}
              </p>
              <div className="sprint-type-actions">
                <button
                  type="button"
                  className="sprint-type-action planning"
                  onClick={() => setStatus("planning")}
                  aria-label={t("sprints.use_planning")}
                >
                  <span className="sprint-type-action-icon" aria-hidden>
                    <CalendarDays size={20} strokeWidth={2.25} />
                  </span>
                  {t("sprints.status.planning")}
                </button>
              </div>
            </div>
          ) : status === "current" ? (
            <p className="muted tiny">{t("sprints.one_current_only")}</p>
          ) : null}

          <div className="row end gap8">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setOpen(false);
                resetForm();
              }}
            >
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !canSubmit}>
              {editing ? t("common.save") : t("common.create")}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
