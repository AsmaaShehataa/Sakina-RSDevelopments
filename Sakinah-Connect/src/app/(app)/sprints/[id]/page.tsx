"use client";
import Link from "next/link";
import { use, useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { ApiError, useApi, post, patch, del, newKey } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { CloseSprintModal, NewProjectModal } from "@/components/forms";
import { Chip, Empty, ErrorState, Field, Modal, ProgressLine, Spinner, Tabs, TaskProgress } from "@/components/ui";
import { fmtDate } from "@/lib/shared/format";

export default function SprintDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useT();
  const router = useRouter();
  const { session } = useSession();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<"projects" | "members" | "progress" | "requests" | "details">("projects");
  const [closeOpen, setCloseOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [planningNotes, setPlanningNotes] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [status, setStatus] = useState<"planning" | "current" | "closed">("planning");
  const [memberId, setMemberId] = useState("");

  const { data, error: err, loading, refresh } = useApi<{
    sprint: any;
    projects: any[];
    members: any[];
    can_manage: boolean;
    can_delete: boolean;
  }>(`/sprints/${id}`);
  const { data: requests, refresh: refreshRequests } = useApi<{ items: any[] }>(
    data?.can_manage ? `/project-requests?sprint_id=${id}` : null,
  );

  useCrumbs([
    { label: t("sprints.title"), href: "/sprints" },
    {
      label: data?.sprint?.name || t("sprints.title"),
      href: tab === "projects" ? undefined : `/sprints/${id}`,
    },
    ...(tab === "members"
      ? [{ label: t("sprints.members") }]
      : tab === "progress"
        ? [{ label: t("sprints.progress_tab") }]
        : tab === "details"
          ? [{ label: t("sprints.details") }]
          : tab === "requests"
            ? [{ label: t("requests.title") }]
            : []),
  ]);

  useEffect(() => {
    if (!data?.sprint) return;
    const s = data.sprint;
    setName(s.name ?? "");
    setDescription(s.description ?? "");
    setPlanningNotes(s.planning_notes ?? "");
    setStartsOn(s.starts_on ? String(s.starts_on).slice(0, 10) : "");
    setEndsOn(s.ends_on ? String(s.ends_on).slice(0, 10) : "");
    setStatus(s.status === "current" || s.status === "closed" ? s.status : "planning");
  }, [data?.sprint]);

  const roster = session?.members ?? [];
  const availableMembers = useMemo(() => {
    const taken = new Set((data?.members ?? []).map((m: any) => m.id));
    return roster.filter((m) => !taken.has(m.id) && m.state !== "inactive");
  }, [roster, data?.members]);

  const remove = async () => {
    if (!data?.sprint) return;
    const s = data.sprint;
    const ok = await confirm({
      title: t("sprints.delete"),
      message: t("sprints.delete_confirm", { name: s.name }),
      confirmLabel: t("sprints.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/sprints/${id}?confirm=true`);
      toast(t("sprints.deleted"), "success");
      router.push("/sprints");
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
            await del(`/sprints/${id}?confirm=true`);
            toast(t("sprints.deleted"), "success");
            router.push("/sprints");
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

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await patch(`/sprints/${id}`, {
        name: name.trim(),
        description: description.trim(),
        planning_notes: planningNotes.trim(),
        starts_on: startsOn || null,
        ends_on: endsOn || null,
        status,
      });
      toast(t("sprints.saved"), "success");
      setEditOpen(false);
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const addMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!memberId) return;
    setBusy(true);
    try {
      await post(`/sprints/${id}/members`, { member_ids: [memberId] }, newKey());
      toast(t("sprints.member_added"), "success");
      setAddMemberOpen(false);
      setMemberId("");
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const removeMember = async (mid: string) => {
    setBusy(true);
    try {
      await del(`/sprints/${id}/members/${mid}`);
      toast(t("sprints.member_removed"), "success");
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (err) return <ErrorState message={err.message} onRetry={refresh} />;
  if (!data) return null;
  const s = data.sprint;
  const openSprint = s.status !== "closed";
  const manage = data.can_manage && openSprint;

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head row gap8" style={{ alignItems: "flex-start" }}>
        <div className="grow">
          <h1>{s.name}</h1>
          <div className="page-sub row gap8">
            <Chip tone={s.status === "current" ? "lime" : s.status === "planning" ? "blue" : "gray"}>
              {t(`sprints.status.${s.status}`)}
            </Chip>
            <span>
              {s.starts_on || s.ends_on
                ? `${s.starts_on ? fmtDate(s.starts_on) : "–"} → ${s.ends_on ? fmtDate(s.ends_on) : "–"}`
                : t("sprints.no_dates")}
            </span>
            {s.managing_department_name && <span className="muted">{s.managing_department_name}</span>}
          </div>
        </div>
        {manage && (
          <button type="button" className="btn" onClick={() => setEditOpen(true)}>
            {t("sprints.edit")}
          </button>
        )}
        {manage && (
          <button type="button" className="btn primary" onClick={() => setProjectOpen(true)}>
            <Plus size={14} /> {t("projects.new")}
          </button>
        )}
        {data.can_manage && s.status === "current" && (
          <button type="button" className="btn" onClick={() => setCloseOpen(true)}>
            {t("sprints.close")}
          </button>
        )}
        {data.can_delete && (
          <button type="button" className="btn" disabled={busy} onClick={remove}>
            {t("sprints.delete")}
          </button>
        )}
      </div>

      <Tabs
        label={t("sprints.title")}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "projects", label: t("sprints.projects") },
          { id: "members", label: t("sprints.members") },
          { id: "progress", label: t("sprints.progress_tab") },
          { id: "details", label: t("sprints.details") },
          ...(data.can_manage ? [{ id: "requests" as const, label: t("requests.title") }] : []),
        ]}
      />

      {tab === "projects" && (
        <div className="stack" style={{ gap: 14 }}>
          {!data.projects?.length ? (
            <Empty
              title={t("sprints.no_projects")}
              hint={manage ? t("sprints.no_projects_hint") : undefined}
              action={
                manage ? (
                  <button type="button" className="btn primary" onClick={() => setProjectOpen(true)}>
                    <Plus size={14} /> {t("projects.new")}
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="project-card-grid">
              {data.projects.map((p: any) => (
                <Link key={p.id} href={`/projects/${p.id}`} className="card project-card">
                  <div className="row gap8" style={{ marginBottom: 8 }}>
                    <Chip tone={p.type === "automation" ? "purple" : "blue"}>{t(`projects.type.${p.type}`)}</Chip>
                    <Chip tone={p.status === "active" ? "green" : p.status === "paused" ? "amber" : "gray"}>
                      {t(`projects.status.${p.completed_at ? "completed" : p.status}`)}
                    </Chip>
                    <span className="mono muted tiny">{p.key_prefix}</span>
                  </div>
                  <strong className="project-card-title">{p.name}</strong>
                  {p.purpose && <p className="muted small project-card-purpose">{p.purpose}</p>}
                  <div className="project-card-foot" style={{ flexDirection: "column", alignItems: "stretch" }}>
                    {p.task_total > 0 ? (
                      <TaskProgress done={p.task_approved ?? 0} total={p.task_total} counts={p.stage_counts} compact />
                    ) : (
                      <span className="muted tiny">{t("sprints.open_project_hint")}</span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "progress" && (
        <div className="panel stack" style={{ padding: 16, gap: 12 }}>
          <div className="row gap8">
            <span className="grow">
              <strong>{t("sprints.progress_tab")}</strong>
              <div className="muted small" style={{ marginTop: 4 }}>
                {t("sprints.progress_hint")}
              </div>
            </span>
            <span className="pct">{s.completion_pct}%</span>
          </div>
          {s.task_total > 0 ? (
            <>
              <ProgressLine done={s.task_done} total={s.task_total} thick />
              <div className="muted small">{t("sprints.progress", { approved: s.task_done, total: s.task_total })}</div>
            </>
          ) : (
            <Empty title={t("sprints.progress_empty")} />
          )}
        </div>
      )}

      {tab === "members" && (
        <div className="stack" style={{ gap: 8 }}>
          {manage && (
            <div className="row end">
              <button type="button" className="btn primary" onClick={() => setAddMemberOpen(true)}>
                <UserPlus size={14} /> {t("sprints.add_member")}
              </button>
            </div>
          )}
          {!data.members?.length && <Empty title={t("sprints.no_members")} />}
          {data.members?.map((m: any) => (
            <div key={m.id} className="panel row gap8" style={{ padding: 12, alignItems: "center" }}>
              <span className="grow">
                {m.display_name}
                {m.department_name ? ` — ${m.department_name}` : ""}
              </span>
              {m.is_admin && <Chip tone="lime">{t("sprints.sprint_admin")}</Chip>}
              {manage && !m.is_admin && (
                <button type="button" className="btn" disabled={busy} onClick={() => removeMember(m.id)}>
                  {t("sprints.remove_member")}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "details" && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="panel" style={{ padding: 14 }}>
            <strong className="small">{t("sprints.description")}</strong>
            <p className="muted small" style={{ margin: "8px 0 0", whiteSpace: "pre-wrap" }}>
              {s.description?.trim() || t("sprints.no_description")}
            </p>
          </div>
          {data.can_manage && (
            <div className="panel" style={{ padding: 14 }}>
              <strong className="small">{t("sprints.planning_notes")}</strong>
              <p className="muted small" style={{ margin: "8px 0 0", whiteSpace: "pre-wrap" }}>
                {s.planning_notes?.trim() || t("sprints.no_planning_notes")}
              </p>
            </div>
          )}
          <div className="panel" style={{ padding: 14 }}>
            <div className="stack" style={{ gap: 6 }}>
              <div className="row gap8">
                <span className="muted small grow">{t("sprints.status_label")}</span>
                <Chip tone={s.status === "current" ? "lime" : s.status === "planning" ? "blue" : "gray"}>
                  {t(`sprints.status.${s.status}`)}
                </Chip>
              </div>
              <div className="row gap8">
                <span className="muted small grow">{t("sprints.starts")}</span>
                <span className="small">{s.starts_on ? fmtDate(s.starts_on) : "–"}</span>
              </div>
              <div className="row gap8">
                <span className="muted small grow">{t("sprints.ends")}</span>
                <span className="small">{s.ends_on ? fmtDate(s.ends_on) : "–"}</span>
              </div>
              {s.managing_department_name && (
                <div className="row gap8">
                  <span className="muted small grow">{t("sprints.managing_department")}</span>
                  <span className="small">{s.managing_department_name}</span>
                </div>
              )}
            </div>
          </div>
          {manage && (
            <div className="row end">
              <button type="button" className="btn" onClick={() => setEditOpen(true)}>
                {t("sprints.edit")}
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "requests" && data.can_manage && (
        <div className="stack" style={{ gap: 8 }}>
          {!requests?.items?.length && <Empty title={t("requests.none")} />}
          {requests?.items?.map((r: any) => (
            <div key={r.id} className="panel row gap8" style={{ padding: 12, alignItems: "center" }}>
              <div className="grow">
                <strong>{r.proposed_name}</strong>
                <div className="muted small">{r.status}</div>
              </div>
              {r.status === "pending" && (
                <>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await post(`/project-requests/${r.id}/review`, { action: "accept" }, newKey());
                        toast(t("requests.reviewed"), "success");
                        refreshRequests();
                        refresh();
                      } catch (err) {
                        error(err);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {t("requests.approve")}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await post(`/project-requests/${r.id}/review`, { action: "reject", note: "Rejected" }, newKey());
                        toast(t("requests.reviewed"), "success");
                        refreshRequests();
                      } catch (err) {
                        error(err);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {t("requests.reject")}
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title={t("sprints.edit")} subtitle={s.name}>
        <form onSubmit={save} className="stack" style={{ gap: 12 }}>
          <Field label={t("sprints.name")} required>
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={160} />
          </Field>
          <Field label={t("sprints.description")}>
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label={t("sprints.planning_notes")}>
            <textarea rows={3} value={planningNotes} onChange={(e) => setPlanningNotes(e.target.value)} />
          </Field>
          <div className="sprint-date-row">
            <Field label={t("sprints.starts")} required>
              <input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} required />
            </Field>
            <Field label={t("sprints.ends")} required>
              <input type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} required min={startsOn || undefined} />
            </Field>
          </div>
          {startsOn && endsOn && endsOn < startsOn && (
            <p className="muted tiny" style={{ color: "var(--danger, #b42318)" }}>
              {t("sprints.ends_before_starts")}
            </p>
          )}
          <Field label={t("sprints.type")}>
            <select value={status} onChange={(e) => setStatus(e.target.value as "planning" | "current" | "closed")}>
              <option value="planning">{t("sprints.status.planning")}</option>
              <option value="current">{t("sprints.status.current")}</option>
              <option value="closed">{t("sprints.status.closed")}</option>
            </select>
          </Field>
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setEditOpen(false)}>
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="btn primary"
              disabled={busy || !name.trim() || !startsOn || !endsOn || endsOn < startsOn}
            >
              {t("common.save")}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={addMemberOpen} onClose={() => setAddMemberOpen(false)} title={t("sprints.add_member")} small>
        <form onSubmit={addMember} className="stack" style={{ gap: 12 }}>
          <Field label={t("sprints.pick_member")} required>
            <select value={memberId} onChange={(e) => setMemberId(e.target.value)} required>
              <option value="">{t("sprints.pick_member")}</option>
              {availableMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                  {m.email ? ` (${m.email})` : ""}
                </option>
              ))}
            </select>
          </Field>
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setAddMemberOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !memberId}>
              {t("sprints.add_member")}
            </button>
          </div>
        </form>
      </Modal>

      <CloseSprintModal
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        sprintId={id}
        sprintName={s.name}
        onClosed={() => refresh()}
      />

      <NewProjectModal
        open={projectOpen}
        onClose={() => setProjectOpen(false)}
        sprintId={id}
        onCreated={() => refresh()}
      />
    </div>
  );
}

