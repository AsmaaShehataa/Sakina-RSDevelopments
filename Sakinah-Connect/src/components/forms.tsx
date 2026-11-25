"use client";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ApiError, get, invalidateAll, newKey, patch, post } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import {
  CLASSIFICATIONS,
  PRIORITIES,
  PROJECT_STATUSES,
  PROJECT_TYPE_MAX,
  type Classification,
  type Priority,
  type ProjectStatus,
} from "@/lib/shared/constants";
import { fmtDate, taskNumber } from "@/lib/shared/format";
import { useSession, useToast } from "./providers";
import { Chip, Field, Modal, Spinner } from "./ui";

type ProjectOpt = { id: string; name: string; key_prefix: string };
type MilestoneOpt = { id: string; title: string };
type DeptMember = { id: string; display_name: string; email?: string | null };
type ProjectRole = "owner" | "member";
type MemberRoles = Record<string, ProjectRole>;

function assignmentsFromRoles(roles: MemberRoles) {
  return Object.entries(roles).map(([member_id, role]) => ({ member_id, role }));
}

export function NewProjectModal({
  open,
  onClose,
  onCreated,
  sprintId,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (p: any) => void;
  sprintId?: string;
}) {
  const { t } = useT();
  const { error, toast } = useToast();
  const [name, setName] = useState("");
  const [type, setType] = useState("");
  const [purpose, setPurpose] = useState("");
  const [sid, setSid] = useState(sprintId ?? "");
  const [sprints, setSprints] = useState<{ id: string; name: string; status: string }[]>([]);
  const [includedDepts, setIncludedDepts] = useState<{ id: string; name: string }[]>([]);
  const [deptId, setDeptId] = useState("");
  const [collabDeptIds, setCollabDeptIds] = useState<string[]>([]);
  const [deptMembers, setDeptMembers] = useState<DeptMember[]>([]);
  const [memberRoles, setMemberRoles] = useState<MemberRoles>({});
  const [busy, setBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const effectiveSprintId = sprintId || sid;
  const assignmentCount = Object.keys(memberRoles).length;
  const rosterDeptIds = useMemo(
    () => [deptId, ...collabDeptIds.filter((id) => id !== deptId)].filter(Boolean),
    [deptId, collabDeptIds],
  );

  useEffect(() => {
    if (open) {
      setName("");
      setType("");
      setPurpose("");
      setSid(sprintId ?? "");
      setFieldErr({});
      setIncludedDepts([]);
      setDeptId("");
      setCollabDeptIds([]);
      setDeptMembers([]);
      setMemberRoles({});
      if (!sprintId) {
        get<{ items: { id: string; name: string; status: string }[] }>("/sprints")
          .then((r) => {
            const openS = r.items.filter((s) => s.status === "planning" || s.status === "current");
            setSprints(openS);
            if (openS[0]) setSid(openS[0].id);
          })
          .catch(() => setSprints([]));
      }
    }
  }, [open, sprintId]);

  useEffect(() => {
    if (!open || !effectiveSprintId) {
      setIncludedDepts([]);
      setDeptId("");
      setCollabDeptIds([]);
      return;
    }
    let cancelled = false;
    get<{ participating_departments?: { id: string; name: string }[] }>(`/sprints/${effectiveSprintId}`)
      .then((r) => {
        if (cancelled) return;
        const depts = r.participating_departments ?? [];
        setIncludedDepts(depts);
        setDeptId((prev) => (prev && depts.some((d) => d.id === prev) ? prev : depts[0]?.id ?? ""));
        setCollabDeptIds((prev) => prev.filter((id) => depts.some((d) => d.id === id)));
      })
      .catch(() => {
        if (!cancelled) {
          setIncludedDepts([]);
          setDeptId("");
          setCollabDeptIds([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, effectiveSprintId]);

  useEffect(() => {
    if (!open || !rosterDeptIds.length) {
      setDeptMembers([]);
      setMemberRoles({});
      return;
    }
    let cancelled = false;
    get<{ items: DeptMember[] }>(`/departments/members?ids=${encodeURIComponent(rosterDeptIds.join(","))}`)
      .then((r) => {
        if (cancelled) return;
        const items = r.items ?? [];
        setDeptMembers(items);
        const next: MemberRoles = {};
        for (const m of items) next[m.id] = "member";
        setMemberRoles(next);
      })
      .catch(() => {
        if (!cancelled) {
          setDeptMembers([]);
          setMemberRoles({});
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, rosterDeptIds.join(",")]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveSprintId) {
      setFieldErr({ sprint_id: t("sprints.none") });
      return;
    }
    setBusy(true);
    setFieldErr({});
    try {
      if (!deptId) {
        setFieldErr({ department_id: t("projects.pick_department") });
        setBusy(false);
        return;
      }
      const assignments = assignmentsFromRoles(memberRoles);
      if (!assignments.length) {
        setFieldErr({ assignments: t("projects.pick_members") });
        setBusy(false);
        return;
      }
      const body: Record<string, unknown> = {
        name: name.trim(),
        type,
        purpose: purpose.trim(),
        sprint_id: effectiveSprintId,
        department_id: deptId,
        collaborating_department_ids: collabDeptIds.filter((id) => id !== deptId),
        assignments,
        approve_direct: true,
      };
      try {
        const p = await post("/projects", body, newKey());
        toast(t("projects.created"), "success");
        invalidateAll();
        onCreated?.(p);
        onClose();
      } catch (err) {
        const ae = err as ApiError;
        if (ae.code === "project_request_required") {
          await post(
            "/project-requests",
            {
              sprint_id: effectiveSprintId,
              proposed_name: name.trim(),
              objective: purpose.trim(),
              description: purpose.trim(),
            },
            newKey(),
          );
          toast(t("projects.request_submitted"), "success");
          invalidateAll();
          onClose();
          return;
        }
        throw err;
      }
    } catch (err) {
      const ae = err as ApiError;
      if (ae.details?.fields) setFieldErr(ae.details.fields);
      else error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("projects.new")}>
      <form onSubmit={submit} className="stack" style={{ gap: 12 }}>
        {!sprintId && (
          <Field label={t("sprints.title")} required>
            <select value={sid} onChange={(e) => setSid(e.target.value)} required>
              <option value="">{t("sprints.none")}</option>
              {sprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({t(`sprints.status.${s.status}`)})
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t("projects.name")} required error={fieldErr.name}>
          <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus maxLength={160} />
        </Field>
        <Field label={t("projects.department")} required error={fieldErr.department_id} hint={t("projects.department_hint")}>
          <select
            value={deptId}
            onChange={(e) => {
              const next = e.target.value;
              setDeptId(next);
              setCollabDeptIds((prev) => prev.filter((id) => id !== next));
            }}
            disabled={!includedDepts.length}
            required
          >
            <option value="">{includedDepts.length ? t("projects.pick_department") : t("common.loading")}</option>
            {includedDepts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>
        {includedDepts.filter((d) => d.id !== deptId).length > 0 && (
          <Field
            label={t("projects.collaborating_departments")}
            hint={t("projects.collaborating_departments_hint")}
            error={fieldErr.collaborating_department_ids}
          >
            <div className="sprint-pick-list">
              {includedDepts
                .filter((d) => d.id !== deptId)
                .map((d) => {
                  const on = collabDeptIds.includes(d.id);
                  return (
                    <label key={d.id} className="sprint-pick-row">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCollabDeptIds((prev) =>
                            checked ? [...prev.filter((id) => id !== d.id), d.id] : prev.filter((id) => id !== d.id),
                          );
                        }}
                      />
                      <span>{d.name}</span>
                    </label>
                  );
                })}
            </div>
          </Field>
        )}
        {!!deptId && (
          <Field label={t("projects.members")} required error={fieldErr.assignments}>
            {!deptMembers.length ? (
              <p className="muted tiny">{t("projects.no_dept_members")}</p>
            ) : (
              <div className="sprint-pick-list project-member-assign">
                {deptMembers.map((m) => {
                  const included = m.id in memberRoles;
                  const role = memberRoles[m.id] ?? "member";
                  return (
                    <div key={m.id} className="project-member-assign-row">
                      <label className="sprint-pick-row grow">
                        <input
                          type="checkbox"
                          checked={included}
                          onChange={(e) => {
                            const on = e.target.checked;
                            setMemberRoles((prev) => {
                              const next = { ...prev };
                              if (on) next[m.id] = prev[m.id] ?? "member";
                              else delete next[m.id];
                              return next;
                            });
                          }}
                        />
                        <span>
                          {m.display_name}
                          {m.email ? <span className="muted tiny"> · {m.email}</span> : null}
                        </span>
                      </label>
                      {included && (
                        <select
                          className="project-member-role"
                          value={role}
                          onChange={(e) =>
                            setMemberRoles((prev) => ({ ...prev, [m.id]: e.target.value as ProjectRole }))
                          }
                          aria-label={t("projects.role_type")}
                        >
                          <option value="owner">{t("projects.role.owner")}</option>
                          <option value="member">{t("projects.role.member")}</option>
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Field>
        )}
        <Field label={t("projects.type_label")} required error={fieldErr.type} hint={t("projects.type_hint")}>
          <input
            value={type}
            onChange={(e) => setType(e.target.value)}
            required
            maxLength={PROJECT_TYPE_MAX}
            placeholder={t("projects.type_placeholder")}
          />
        </Field>
        <Field label={t("projects.purpose")} required error={fieldErr.purpose}>
          <textarea rows={3} value={purpose} onChange={(e) => setPurpose(e.target.value)} required maxLength={500} />
        </Field>
        <div className="row end gap8">
          <button type="button" className="btn" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            className="btn primary"
            disabled={
              busy || !name.trim() || !type.trim() || !purpose.trim() || !effectiveSprintId || !deptId || !assignmentCount
            }
          >
            {busy ? <Spinner /> : null}
            {t("common.create")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function EditProjectModal({
  open,
  onClose,
  project,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  project: {
    id: string;
    name: string;
    purpose: string;
    type: string;
    status: string;
    version: number;
    sprint_id?: string;
    department_id?: string | null;
    collaborating_departments?: { id: string; name: string }[] | null;
    completed_at?: string | null;
    archived_at?: string | null;
  } | null;
  onSaved?: () => void;
}) {
  const { t } = useT();
  const { error, toast } = useToast();
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState<ProjectStatus>("planned");
  const [deptId, setDeptId] = useState("");
  const [collabDeptIds, setCollabDeptIds] = useState<string[]>([]);
  const [includedDepts, setIncludedDepts] = useState<{ id: string; name: string }[]>([]);
  const [deptMembers, setDeptMembers] = useState<DeptMember[]>([]);
  const [memberRoles, setMemberRoles] = useState<MemberRoles>({});
  const [busy, setBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const assignmentCount = Object.keys(memberRoles).length;
  const rosterDeptIds = useMemo(
    () => [deptId, ...collabDeptIds.filter((id) => id !== deptId)].filter(Boolean),
    [deptId, collabDeptIds],
  );

  // Seed once when the modal opens — do not reset on polling refreshes of `project`.
  useEffect(() => {
    if (!open || !project) return;
    setName(project.name ?? "");
    setPurpose(project.purpose ?? "");
    setType(project.type ?? "");
    const st = project.completed_at ? "active" : project.archived_at ? "paused" : (project.status as ProjectStatus);
    setStatus(PROJECT_STATUSES.includes(st as ProjectStatus) ? (st as ProjectStatus) : "planned");
    setDeptId(project.department_id ?? "");
    setCollabDeptIds((project.collaborating_departments ?? []).map((d) => d.id));
    setMemberRoles({});
    setFieldErr({});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed only on open / project switch
  }, [open, project?.id]);

  useEffect(() => {
    if (!open || !project?.sprint_id) {
      setIncludedDepts([]);
      return;
    }
    let cancelled = false;
    const sprintId = project.sprint_id;
    const currentDept = project.department_id ?? "";
    get<{ participating_departments?: { id: string; name: string }[] }>(`/sprints/${sprintId}`)
      .then((r) => {
        if (cancelled) return;
        const depts = r.participating_departments ?? [];
        setIncludedDepts(depts);
        setDeptId((prev) => {
          if (prev && depts.some((d) => d.id === prev)) return prev;
          if (currentDept && depts.some((d) => d.id === currentDept)) return currentDept;
          return depts[0]?.id || "";
        });
        setCollabDeptIds((prev) => prev.filter((id) => depts.some((d) => d.id === id)));
      })
      .catch(() => {
        if (!cancelled) setIncludedDepts([]);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load roster once per open/sprint
  }, [open, project?.sprint_id]);

  useEffect(() => {
    if (!open || !rosterDeptIds.length) {
      setDeptMembers([]);
      setMemberRoles({});
      return;
    }
    let cancelled = false;
    get<{ items: DeptMember[] }>(`/departments/members?ids=${encodeURIComponent(rosterDeptIds.join(","))}`)
      .then((r) => {
        if (cancelled) return;
        const items = r.items ?? [];
        setDeptMembers(items);
        setMemberRoles((prev) => {
          const next: MemberRoles = {};
          for (const m of items) {
            if (prev[m.id]) next[m.id] = prev[m.id];
            else next[m.id] = "member";
          }
          return Object.keys(prev).length ? next : Object.fromEntries(items.map((m) => [m.id, "member" as ProjectRole]));
        });
      })
      .catch(() => {
        if (!cancelled) {
          setDeptMembers([]);
          setMemberRoles({});
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, rosterDeptIds.join(",")]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    const assignments = assignmentsFromRoles(memberRoles);
    if (!assignments.length) {
      setFieldErr({ assignments: t("projects.pick_members") });
      return;
    }
    setBusy(true);
    setFieldErr({});
    try {
      await patch(`/projects/${project.id}`, {
        expected_version: project.version,
        name: name.trim(),
        purpose: purpose.trim(),
        type,
        status,
        department_id: deptId || undefined,
        collaborating_department_ids: collabDeptIds.filter((id) => id !== deptId),
        assignments,
      });
      toast(t("projects.saved"), "success");
      invalidateAll();
      onSaved?.();
      onClose();
    } catch (err) {
      const ae = err as ApiError;
      if (ae.details?.fields) setFieldErr(ae.details.fields);
      else error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("projects.edit")} subtitle={project?.name}>
      <form onSubmit={submit} className="stack" style={{ gap: 12 }}>
        <Field label={t("projects.name")} required error={fieldErr.name}>
          <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus maxLength={160} />
        </Field>
        <Field label={t("projects.purpose")} required error={fieldErr.purpose}>
          <textarea rows={3} value={purpose} onChange={(e) => setPurpose(e.target.value)} required maxLength={500} />
        </Field>
        <Field label={t("projects.type_label")} required error={fieldErr.type} hint={t("projects.type_hint")}>
          <input
            value={type}
            onChange={(e) => setType(e.target.value)}
            required
            maxLength={PROJECT_TYPE_MAX}
            placeholder={t("projects.type_placeholder")}
          />
        </Field>
        <Field label={t("projects.department")} required error={fieldErr.department_id} hint={t("projects.department_hint")}>
          <select
            value={deptId}
            onChange={(e) => {
              const next = e.target.value;
              setDeptId(next);
              setCollabDeptIds((prev) => prev.filter((id) => id !== next));
            }}
            disabled={!includedDepts.length}
            required
          >
            <option value="">{includedDepts.length ? t("projects.pick_department") : t("common.loading")}</option>
            {includedDepts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>
        {includedDepts.filter((d) => d.id !== deptId).length > 0 && (
          <Field
            label={t("projects.collaborating_departments")}
            hint={t("projects.collaborating_departments_hint")}
            error={fieldErr.collaborating_department_ids}
          >
            <div className="sprint-pick-list">
              {includedDepts
                .filter((d) => d.id !== deptId)
                .map((d) => {
                  const on = collabDeptIds.includes(d.id);
                  return (
                    <label key={d.id} className="sprint-pick-row">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCollabDeptIds((prev) =>
                            checked ? [...prev.filter((id) => id !== d.id), d.id] : prev.filter((id) => id !== d.id),
                          );
                        }}
                      />
                      <span>{d.name}</span>
                    </label>
                  );
                })}
            </div>
          </Field>
        )}
        {!!deptId && (
          <Field label={t("projects.members")} required error={fieldErr.assignments}>
            {!deptMembers.length ? (
              <p className="muted tiny">{t("projects.no_dept_members")}</p>
            ) : (
              <div className="sprint-pick-list project-member-assign">
                {deptMembers.map((m) => {
                  const included = m.id in memberRoles;
                  const role = memberRoles[m.id] ?? "member";
                  return (
                    <div key={m.id} className="project-member-assign-row">
                      <label className="sprint-pick-row grow">
                        <input
                          type="checkbox"
                          checked={included}
                          onChange={(e) => {
                            const on = e.target.checked;
                            setMemberRoles((prev) => {
                              const next = { ...prev };
                              if (on) next[m.id] = prev[m.id] ?? "member";
                              else delete next[m.id];
                              return next;
                            });
                          }}
                        />
                        <span>
                          {m.display_name}
                          {m.email ? <span className="muted tiny"> · {m.email}</span> : null}
                        </span>
                      </label>
                      {included && (
                        <select
                          className="project-member-role"
                          value={role}
                          onChange={(e) =>
                            setMemberRoles((prev) => ({ ...prev, [m.id]: e.target.value as ProjectRole }))
                          }
                          aria-label={t("projects.role_type")}
                        >
                          <option value="owner">{t("projects.role.owner")}</option>
                          <option value="member">{t("projects.role.member")}</option>
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Field>
        )}
        <Field label={t("projects.status_label")} required>
          <select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
            {PROJECT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {t(`projects.status.${st}`)}
              </option>
            ))}
          </select>
        </Field>
        <div className="row end gap8">
          <button type="button" className="btn" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={busy || !name.trim() || !purpose.trim() || !deptId || !assignmentCount}>
            {busy ? <Spinner /> : null}
            {t("common.save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function EditMilestoneModal({
  open,
  onClose,
  milestone,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  milestone: { id: string; title: string; outcome: string; target_date?: string | null; version: number } | null;
  onSaved?: () => void;
}) {
  const { t } = useT();
  const { error, toast } = useToast();
  const [title, setTitle] = useState("");
  const [outcome, setOutcome] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && milestone) {
      setTitle(milestone.title ?? "");
      setOutcome(milestone.outcome ?? "");
      setTarget(milestone.target_date ? String(milestone.target_date).slice(0, 10) : "");
    }
  }, [open, milestone]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!milestone) return;
    setBusy(true);
    try {
      await patch(`/milestones/${milestone.id}`, {
        expected_version: milestone.version,
        title: title.trim(),
        outcome: outcome.trim(),
        target_date: target || null,
      });
      toast(t("milestones.saved"), "success");
      invalidateAll();
      onSaved?.();
      onClose();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("milestones.edit")} subtitle={milestone?.title}>
      <form onSubmit={submit} className="stack" style={{ gap: 12 }}>
        <Field label={t("milestones.title")} required>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus maxLength={160} />
        </Field>
        <Field label={t("milestones.outcome")} required>
          <textarea rows={3} value={outcome} onChange={(e) => setOutcome(e.target.value)} required maxLength={500} />
        </Field>
        <Field label={t("milestones.target")}>
          <input type="date" value={target} onChange={(e) => setTarget(e.target.value)} />
        </Field>
        <div className="row end gap8">
          <button type="button" className="btn" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={busy || !title.trim() || !outcome.trim()}>
            {busy ? <Spinner /> : null}
            {t("common.save")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function NewMilestoneModal({
  open,
  onClose,
  projectId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  onCreated?: (m: any) => void;
}) {
  const { t } = useT();
  const { error, toast } = useToast();
  const [title, setTitle] = useState("");
  const [outcome, setOutcome] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle("");
      setOutcome("");
      setTarget("");
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const m = await post(
        "/milestones",
        { project_id: projectId, title: title.trim(), outcome: outcome.trim(), target_date: target || null },
        newKey(),
      );
      toast(t("milestones.created"), "success");
      invalidateAll();
      onCreated?.(m);
      onClose();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("milestones.new")}>
      <form onSubmit={submit}>
        <Field label={t("milestones.title")} required>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus maxLength={160} />
        </Field>
        <Field label={t("milestones.outcome")} required>
          <textarea rows={3} value={outcome} onChange={(e) => setOutcome(e.target.value)} required maxLength={500} />
        </Field>
        <Field label={t("milestones.target")}>
          <input type="date" value={target} onChange={(e) => setTarget(e.target.value)} />
        </Field>
        <div className="row end gap8">
          <button type="button" className="btn" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={busy || !title.trim() || !outcome.trim()}>
            {busy ? <Spinner /> : null}
            {t("common.create")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function NewTaskModal({
  open,
  onClose,
  projectId,
  milestoneId,
  projectOptions,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  projectId?: string;
  milestoneId?: string;
  /** When set (e.g. sprint projects), use this list instead of fetching all projects. */
  projectOptions?: ProjectOpt[];
  onCreated?: (task: any) => void;
}) {
  const { t } = useT();
  const { session } = useSession();
  const { error, toast } = useToast();
  const [projects, setProjects] = useState<ProjectOpt[]>([]);
  const [milestones, setMilestones] = useState<MilestoneOpt[]>([]);
  const [assignees, setAssignees] = useState<DeptMember[]>([]);
  const [pid, setPid] = useState(projectId ?? "");
  const [mid, setMid] = useState(milestoneId ?? "");
  const [title, setTitle] = useState("");
  const [expected, setExpected] = useState("");
  const [priority, setPriority] = useState<Priority>(3);
  const [classification, setClassification] = useState<Classification | "">("");
  const [assignee, setAssignee] = useState("");
  const [due, setDue] = useState("");
  const [useExpected, setUseExpected] = useState(true);
  const [busy, setBusy] = useState(false);

  const projectOptionsKey = projectOptions?.map((p) => p.id).join(",") ?? "";

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setExpected("");
    setPriority(3);
    setClassification("");
    setAssignee("");
    setDue("");
    setUseExpected(true);
    setPid(projectId ?? (projectOptions?.length === 1 ? projectOptions[0].id : ""));
    setMid(milestoneId ?? "");
    setAssignees([]);
    if (projectOptions?.length) {
      setProjects(projectOptions);
    } else if (!projectId) {
      get<{ items: ProjectOpt[] }>("/projects").then((r) => setProjects(r.items)).catch(() => setProjects([]));
    } else {
      setProjects([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, projectId, milestoneId, projectOptionsKey]);

  useEffect(() => {
    if (!open || !pid) {
      setMilestones([]);
      setAssignees([]);
      return;
    }
    get<{
      project: {
        department_id?: string | null;
        collaborating_departments?: { id: string; name: string }[] | null;
      };
      milestones: MilestoneOpt[];
    }>(`/projects/${pid}`)
      .then((r) => {
        setMilestones(r.milestones);
        if (milestoneId && r.milestones.some((m) => m.id === milestoneId)) setMid(milestoneId);
        else if (!r.milestones.some((m) => m.id === mid)) setMid(r.milestones[0]?.id ?? "");
        const deptIds = [
          r.project?.department_id,
          ...(r.project?.collaborating_departments ?? []).map((d) => d.id),
        ].filter(Boolean) as string[];
        if (!deptIds.length) {
          setAssignees([]);
          return;
        }
        return get<{ items: DeptMember[] }>(`/departments/members?ids=${encodeURIComponent(deptIds.join(","))}`).then((m) => {
          setAssignees(m.items);
          setAssignee((prev) => {
            if (prev && m.items.some((x) => x.id === prev)) return prev;
            const me = session?.me.id;
            if (me && m.items.some((x) => x.id === me)) return me;
            return "";
          });
        });
      })
      .catch(() => {
        setMilestones([]);
        setAssignees([]);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pid]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pid || !mid) return;
    setBusy(true);
    try {
      const task = await post(
        "/tasks",
        {
          project_id: pid,
          milestone_id: mid,
          title: title.trim(),
          expected_result: expected.trim() || undefined,
          priority,
          classification: classification || null,
          assignee_id: assignee || null,
          due_date: due || null,
          use_expected_as_check: useExpected && !!expected.trim(),
        },
        newKey(),
      );
      toast(t("task.created", { key: task.key }), "success");
      invalidateAll();
      onCreated?.(task);
      onClose();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("task.new")} wide>
      <form onSubmit={submit}>
        {(!projectId || (projectOptions && projectOptions.length > 1)) && (
          <Field label={t("task.project")} required>
            <select value={pid} onChange={(e) => setPid(e.target.value)} required>
              <option value="">{t("common.select")}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t("task.milestone")} required>
          <select value={mid} onChange={(e) => setMid(e.target.value)} required disabled={!pid}>
            <option value="">{t("common.select")}</option>
            {milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("task.title")} required>
          <input value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus maxLength={160} />
        </Field>
        <Field label={t("task.expected")} hint={t("task.expected_hint")}>
          <textarea rows={3} value={expected} onChange={(e) => setExpected(e.target.value)} maxLength={2000} />
        </Field>
        {!!expected.trim() && (
          <label className="row gap8 small" style={{ marginBottom: 12 }}>
            <input type="checkbox" checked={useExpected} onChange={(e) => setUseExpected(e.target.checked)} />
            {t("task.use_expected_check")}
          </label>
        )}
        <div className="meta-grid">
          <Field label={t("task.assignee")}>
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)} disabled={!pid}>
              <option value="">{t("task.unassigned")}</option>
              {assignees.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("task.priority")}>
            <select value={priority} onChange={(e) => setPriority(Number(e.target.value) as Priority)}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {t(`priority.${p}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("task.classification")}>

            <select value={classification} onChange={(e) => setClassification(e.target.value as Classification | "")}>
              <option value="">{t("common.none")}</option>
              {CLASSIFICATIONS.map((c) => (
                <option key={c} value={c}>
                  {t(`classification.${c}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("task.due")}>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
        <div className="row end gap8">
          <button type="button" className="btn" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={busy || !title.trim() || !pid || !mid}>
            {busy ? <Spinner /> : null}
            {t("common.create")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ close sprint + rollover
type ClosureTask = {
  id: string;
  key: string;
  title: string;
  stage: string;
  due_date?: string | null;
  project_id: string;
  milestone_id: string | null;
  project_name: string;
  project_purpose?: string | null;
  project_department_id?: string | null;
  milestone_title?: string | null;
  assignee_id?: string | null;
  assignee_name?: string | null;
};
type ClosureRequest = { id: string; proposed_name: string; status: string };
type ClosureEvent = { id: string; title: string; starts_at: string; project_id: string; project_name: string };
type DestSprint = { id: string; name: string; status: string };
type NextSprintSeed = {
  name: string;
  status: "planning";
  starts_on: string;
  ends_on: string;
  included_department_ids: string[];
  member_ids: string[];
  admin_ids: string[];
};
type TaskPlan = {
  dest_sprint_id: string;
  dest_project_id: string;
  dest_milestone_id: string;
  reason: string;
  /** "" = unassigned */
  assignee_id: string;
};
type ReqPlan = { action: "reject" | "transfer"; note?: string; dest_sprint_id?: string };
type EvPlan = { action: "cancel" | "transfer"; dest_project_id?: string };
type SprintMemberOpt = { id: string; display_name: string };

export function CloseSprintModal({
  open,
  onClose,
  sprintId,
  sprintName,
  onClosed,
}: {
  open: boolean;
  onClose: () => void;
  sprintId: string;
  sprintName: string;
  onClosed?: () => void;
}) {
  const { t } = useT();
  const { error, toast } = useToast();
  const { session } = useSession();
  const meId = session?.me?.id ?? "";
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reason, setReason] = useState("");
  const [tasks, setTasks] = useState<ClosureTask[]>([]);
  const [requests, setRequests] = useState<ClosureRequest[]>([]);
  const [events, setEvents] = useState<ClosureEvent[]>([]);
  const [destSprints, setDestSprints] = useState<DestSprint[]>([]);
  const [seed, setSeed] = useState<NextSprintSeed | null>(null);
  const [newSprintName, setNewSprintName] = useState("");
  const [newStartsOn, setNewStartsOn] = useState("");
  const [newEndsOn, setNewEndsOn] = useState("");
  const [taskPlans, setTaskPlans] = useState<Record<string, TaskPlan>>({});
  const [reqPlans, setReqPlans] = useState<Record<string, ReqPlan>>({});
  const [evPlans, setEvPlans] = useState<Record<string, EvPlan>>({});
  const [projectsBySprint, setProjectsBySprint] = useState<Record<string, ProjectOpt[]>>({});
  const [milestonesByProject, setMilestonesByProject] = useState<Record<string, MilestoneOpt[]>>({});
  const [membersBySprint, setMembersBySprint] = useState<Record<string, SprintMemberOpt[]>>({});
  /** Task id currently showing the "create destination project" form (name is user-entered). */
  const [createProjectTaskId, setCreateProjectTaskId] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectPurpose, setNewProjectPurpose] = useState("");
  const defaultReason = t("sprints.rollover_reason_default");

  const applyPreview = (
    res: {
      unfinished_tasks: ClosureTask[];
      pending_requests: ClosureRequest[];
      future_events: ClosureEvent[];
      destination_sprints: DestSprint[];
      next_sprint_seed?: NextSprintSeed;
    },
    preferDestId?: string,
  ) => {
    const unfinished = res.unfinished_tasks ?? [];
    const dests = res.destination_sprints ?? [];
    setTasks(unfinished);
    setRequests(res.pending_requests ?? []);
    setEvents(res.future_events ?? []);
    setDestSprints(dests);
    setSeed(res.next_sprint_seed ?? null);
    if (res.next_sprint_seed) {
      setNewSprintName(res.next_sprint_seed.name);
      setNewStartsOn(String(res.next_sprint_seed.starts_on).slice(0, 10));
      setNewEndsOn(String(res.next_sprint_seed.ends_on).slice(0, 10));
    }
    const firstDest = preferDestId && dests.some((d) => d.id === preferDestId) ? preferDestId : dests[0]?.id ?? "";
    const plans: Record<string, TaskPlan> = {};
    for (const task of unfinished) {
      plans[task.id] = {
        dest_sprint_id: firstDest,
        dest_project_id: "",
        dest_milestone_id: "",
        reason: defaultReason,
        assignee_id: task.assignee_id ?? "",
      };
    }
    setTaskPlans(plans);
    const rPlans: Record<string, ReqPlan> = {};
    for (const r of res.pending_requests ?? []) {
      rPlans[r.id] = { action: "reject", note: "Rejected during sprint closure", dest_sprint_id: firstDest };
    }
    setReqPlans(rPlans);
    const ePlans: Record<string, EvPlan> = {};
    for (const e of res.future_events ?? []) {
      ePlans[e.id] = { action: "cancel" };
    }
    setEvPlans(ePlans);
    if (firstDest) {
      void loadProjects(firstDest, true);
      void loadSprintMembers(firstDest, true);
    }
  };

  const reloadPreview = async (preferDestId?: string) => {
    const res = await get<{
      unfinished_tasks: ClosureTask[];
      pending_requests: ClosureRequest[];
      future_events: ClosureEvent[];
      destination_sprints: DestSprint[];
      next_sprint_seed?: NextSprintSeed;
    }>(`/sprints/${sprintId}/closure-preview`);
    setProjectsBySprint({});
    setMilestonesByProject({});
    setMembersBySprint({});
    applyPreview(res, preferDestId);
    return res;
  };

  useEffect(() => {
    if (!open) return;
    setReason("");
    setBusy(false);
    setLoading(true);
    setTaskPlans({});
    setReqPlans({});
    setEvPlans({});
    setProjectsBySprint({});
    setMilestonesByProject({});
    setMembersBySprint({});
    setCreateProjectTaskId(null);
    setNewProjectName("");
    setNewProjectPurpose("");
    reloadPreview()
      .catch((err) => {
        error(err);
        onClose();
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per open
  }, [open, sprintId]);

  const openCreateProjectForm = (task: ClosureTask) => {
    setCreateProjectTaskId(task.id);
    setNewProjectName(task.project_name || "");
    setNewProjectPurpose((task.project_purpose || task.project_name || "").slice(0, 500));
  };

  const loadProjects = async (sid: string, force = false) => {
    if (!sid || (!force && projectsBySprint[sid])) return;
    try {
      const res = await get<{ items: ProjectOpt[] }>(`/projects?sprint_id=${encodeURIComponent(sid)}`);
      setProjectsBySprint((prev) => ({ ...prev, [sid]: res.items ?? [] }));
    } catch (err) {
      error(err);
    }
  };

  const loadMilestones = async (pid: string, force = false) => {
    if (!pid || (!force && milestonesByProject[pid])) return;
    try {
      const res = await get<{ milestones: MilestoneOpt[] }>(`/projects/${pid}`);
      setMilestonesByProject((prev) => ({ ...prev, [pid]: res.milestones ?? [] }));
    } catch (err) {
      error(err);
    }
  };

  const loadSprintMembers = async (sid: string, force = false) => {
    if (!sid || (!force && membersBySprint[sid])) return;
    try {
      const res = await get<{ members: SprintMemberOpt[] }>(`/sprints/${sid}`);
      setMembersBySprint((prev) => ({ ...prev, [sid]: res.members ?? [] }));
    } catch (err) {
      error(err);
    }
  };

  const patchTask = (taskId: string, patch: Partial<TaskPlan>) => {
    setTaskPlans((prev) => {
      const cur = prev[taskId] ?? {
        dest_sprint_id: "",
        dest_project_id: "",
        dest_milestone_id: "",
        reason: defaultReason,
        assignee_id: "",
      };
      return { ...prev, [taskId]: { ...cur, ...patch } };
    });
  };

  const onSprintChange = async (taskId: string, sid: string) => {
    patchTask(taskId, { dest_sprint_id: sid, dest_project_id: "", dest_milestone_id: "" });
    await Promise.all([loadProjects(sid, true), loadSprintMembers(sid)]);
  };

  const onProjectChange = async (taskId: string, pid: string) => {
    patchTask(taskId, { dest_project_id: pid, dest_milestone_id: "" });
    await loadMilestones(pid, true);
  };

  const createPlanningSprint = async () => {
    if (!seed) return;
    if (!newSprintName.trim() || !newStartsOn || !newEndsOn || newEndsOn < newStartsOn) return;
    if (!seed.included_department_ids.length || !seed.admin_ids.length) {
      error(new ApiError(422, "validation_error", t("sprints.rollover_no_dest")));
      return;
    }
    setBusy(true);
    try {
      const created = await post<{ id: string }>(
        "/sprints",
        {
          name: newSprintName.trim(),
          status: "planning",
          starts_on: newStartsOn,
          ends_on: newEndsOn,
          included_department_ids: seed.included_department_ids,
          member_ids: seed.member_ids,
          admin_ids: seed.admin_ids,
        },
        newKey(),
      );
      toast(t("sprints.rollover_sprint_created"), "success");
      await reloadPreview(created.id);
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const createReceivingProject = async (task: ClosureTask, destSprintId: string) => {
    const name = newProjectName.trim();
    const purpose = newProjectPurpose.trim() || name;
    if (!destSprintId || !task.project_department_id || !meId || !name) return;
    setBusy(true);
    try {
      const created = await post<{ project: { id: string } }>(
        "/projects",
        {
          name,
          type: "internal_software",
          purpose: purpose.slice(0, 500),
          sprint_id: destSprintId,
          department_id: task.project_department_id,
          assignments: [{ member_id: meId, role: "owner" }],
          approve_direct: true,
        },
        newKey(),
      );
      const projectId = created.project?.id;
      if (!projectId) throw new ApiError(500, "error", t("error.generic"));
      const ms = await post<{ id: string; title: string }>(
        "/milestones",
        {
          project_id: projectId,
          title: task.milestone_title || t("sprints.rollover_milestone_default"),
          outcome: t("sprints.rollover_milestone_outcome"),
        },
        newKey(),
      );
      toast(t("sprints.rollover_project_created"), "success");
      setCreateProjectTaskId(null);
      setNewProjectName("");
      setNewProjectPurpose("");
      await loadProjects(destSprintId, true);
      setMilestonesByProject((prev) => ({
        ...prev,
        [projectId]: [{ id: ms.id, title: ms.title }, ...(prev[projectId] ?? [])],
      }));
      patchTask(task.id, {
        dest_sprint_id: destSprintId,
        dest_project_id: projectId,
        dest_milestone_id: ms.id,
      });
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const applyFirstToAll = () => {
    const first = tasks[0] ? taskPlans[tasks[0].id] : null;
    if (!first?.dest_sprint_id || !first.dest_project_id || !first.dest_milestone_id) return;
    setTaskPlans((prev) => {
      const next = { ...prev };
      for (const task of tasks) {
        next[task.id] = {
          ...first,
          reason: next[task.id]?.reason || first.reason || defaultReason,
          assignee_id: next[task.id]?.assignee_id ?? first.assignee_id,
        };
      }
      return next;
    });
  };

  const tasksReady = useMemo(
    () =>
      tasks.every((task) => {
        const p = taskPlans[task.id];
        return !!p?.dest_sprint_id && !!p.dest_project_id && !!p.dest_milestone_id && !!p.reason?.trim();
      }),
    [tasks, taskPlans],
  );

  const requestsReady = useMemo(
    () =>
      requests.every((r) => {
        const p = reqPlans[r.id];
        if (!p) return false;
        if (p.action === "transfer") return !!p.dest_sprint_id;
        return true;
      }),
    [requests, reqPlans],
  );

  const eventsReady = useMemo(
    () =>
      events.every((e) => {
        const p = evPlans[e.id];
        if (!p) return false;
        if (p.action === "transfer") return !!p.dest_project_id;
        return true;
      }),
    [events, evPlans],
  );

  const canSubmit = !!reason.trim() && tasksReady && requestsReady && eventsReady && !loading;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    try {
      await post(
        `/sprints/${sprintId}/close`,
        {
          reason: reason.trim(),
          rollovers: tasks.map((task) => {
            const p = taskPlans[task.id];
            return {
              task_id: task.id,
              dest_sprint_id: p.dest_sprint_id,
              dest_project_id: p.dest_project_id,
              dest_milestone_id: p.dest_milestone_id,
              reason: (p.reason || defaultReason).trim(),
              assignee_id: p.assignee_id ? p.assignee_id : null,
            };
          }),
          request_resolutions: requests.map((r) => {
            const p = reqPlans[r.id];
            return {
              request_id: r.id,
              action: p.action,
              note: p.note,
              dest_sprint_id: p.action === "transfer" ? p.dest_sprint_id : undefined,
            };
          }),
          event_resolutions: events.map((ev) => {
            const p = evPlans[ev.id];
            return {
              event_id: ev.id,
              action: p.action,
              dest_project_id: p.action === "transfer" ? p.dest_project_id : undefined,
            };
          }),
        },
        newKey(),
      );
      toast(t("sprints.closed"), "success");
      invalidateAll();
      onClosed?.();
      onClose();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("sprints.close")} subtitle={sprintName} wide>
      {loading ? (
        <div className="row gap8" style={{ padding: "12px 0" }}>
          <Spinner size={16} />
          <span className="muted small">{t("sprints.close_loading")}</span>
        </div>
      ) : (
        <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
          <p className="muted small">{t("sprints.close_hint")}</p>
          <Field label={t("sprints.closure_reason")} required>
            <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required />
          </Field>

          {!tasks.length && !requests.length && !events.length ? (
            <p className="muted small">{t("sprints.close_ready")}</p>
          ) : null}

          {!!tasks.length && (
            <div className="stack" style={{ gap: 10 }}>
              <div>
                <strong className="small">{t("sprints.rollover_section")}</strong>
                <p className="muted tiny" style={{ margin: "4px 0 0" }}>
                  {t("sprints.close_blocked", { n: tasks.length })} {t("sprints.rollover_hint")}
                </p>
              </div>

              {!destSprints.length && (
                <div className="panel stack" style={{ gap: 10, padding: 12 }}>
                  <p className="muted small" style={{ margin: 0 }}>
                    {t("sprints.rollover_no_dest")}
                  </p>
                  <p className="muted tiny" style={{ margin: 0 }}>
                    {t("sprints.rollover_create_sprint_hint")}
                  </p>
                  <Field label={t("sprints.name")} required>
                    <input value={newSprintName} onChange={(e) => setNewSprintName(e.target.value)} required maxLength={160} />
                  </Field>
                  <div className="sprint-date-row">
                    <Field label={t("sprints.starts")} required>
                      <input type="date" value={newStartsOn} onChange={(e) => setNewStartsOn(e.target.value)} required />
                    </Field>
                    <Field label={t("sprints.ends")} required>
                      <input
                        type="date"
                        value={newEndsOn}
                        onChange={(e) => setNewEndsOn(e.target.value)}
                        required
                        min={newStartsOn || undefined}
                      />
                    </Field>
                  </div>
                  <div className="row end">
                    <button
                      type="button"
                      className="btn primary"
                      disabled={
                        busy ||
                        !seed ||
                        !newSprintName.trim() ||
                        !newStartsOn ||
                        !newEndsOn ||
                        newEndsOn < newStartsOn ||
                        !seed.admin_ids.length
                      }
                      onClick={createPlanningSprint}
                    >
                      {busy ? <Spinner /> : null}
                      {t("sprints.rollover_create_sprint")}
                    </button>
                  </div>
                </div>
              )}

              {tasks.length > 1 && (
                <button type="button" className="btn" disabled={!tasks[0] || !taskPlans[tasks[0].id]?.dest_milestone_id} onClick={applyFirstToAll}>
                  {t("sprints.rollover_apply_all")}
                </button>
              )}
              {tasks.map((task) => {
                const plan = taskPlans[task.id];
                const projects = plan?.dest_sprint_id ? projectsBySprint[plan.dest_sprint_id] ?? [] : [];
                const milestones = plan?.dest_project_id ? milestonesByProject[plan.dest_project_id] ?? [] : [];
                const members = plan?.dest_sprint_id ? membersBySprint[plan.dest_sprint_id] ?? [] : [];
                const assigneeOptions = (() => {
                  const map = new Map<string, string>();
                  if (task.assignee_id && task.assignee_name) map.set(task.assignee_id, task.assignee_name);
                  for (const m of members) map.set(m.id, m.display_name);
                  return [...map.entries()].map(([id, name]) => ({ id, name }));
                })();
                return (
                  <div key={task.id} className="panel stack" style={{ gap: 8, padding: 12 }}>
                    <div className="row gap8" style={{ alignItems: "center", flexWrap: "wrap" }}>
                      <strong className="small">{taskNumber(task.key)}</strong>
                      <span className="small grow">{task.title}</span>
                      <Chip tone="gray">{t(`stage.${task.stage}` as any)}</Chip>
                      {task.due_date ? <span className="muted tiny">{fmtDate(task.due_date)}</span> : null}
                    </div>
                    <div className="muted tiny">
                      {task.project_name}
                      {task.milestone_title ? ` · ${task.milestone_title}` : ""}
                      {task.assignee_name ? ` · ${task.assignee_name}` : ` · ${t("task.unassigned")}`}
                    </div>
                    <div className="sprint-date-row">
                      <Field label={t("sprints.rollover_dest_sprint")} required>
                        <select
                          value={plan?.dest_sprint_id ?? ""}
                          onChange={(e) => onSprintChange(task.id, e.target.value)}
                          required
                          disabled={!destSprints.length}
                        >
                          <option value="">{t("sprints.rollover_pick_sprint")}</option>
                          {destSprints.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({t(`sprints.status.${s.status}`)})
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label={t("sprints.rollover_dest_project")} required>
                        <select
                          value={plan?.dest_project_id ?? ""}
                          onChange={(e) => onProjectChange(task.id, e.target.value)}
                          required
                          disabled={!plan?.dest_sprint_id}
                        >
                          <option value="">
                            {plan?.dest_sprint_id && !projects.length
                              ? t("sprints.rollover_no_projects")
                              : t("sprints.rollover_pick_project")}
                          </option>
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                    {!!plan?.dest_sprint_id && createProjectTaskId !== task.id && (
                      <div className="row gap8" style={{ alignItems: "center", flexWrap: "wrap" }}>
                        <span className="muted tiny grow">
                          {!projects.length
                            ? t("sprints.rollover_create_project_hint")
                            : t("sprints.rollover_create_another_project_hint")}
                        </span>
                        <button
                          type="button"
                          className="btn"
                          disabled={busy || !task.project_department_id || !meId}
                          onClick={() => openCreateProjectForm(task)}
                        >
                          {t("sprints.rollover_create_project")}
                        </button>
                      </div>
                    )}
                    {!!plan?.dest_sprint_id && createProjectTaskId === task.id && (
                      <div className="panel stack" style={{ gap: 10, padding: 12 }}>
                        <p className="muted tiny" style={{ margin: 0 }}>
                          {t("sprints.rollover_name_project_hint")}
                        </p>
                        <Field label={t("projects.name")} required>
                          <input
                            value={newProjectName}
                            onChange={(e) => setNewProjectName(e.target.value)}
                            required
                            autoFocus
                            maxLength={160}
                            placeholder={task.project_name || undefined}
                          />
                        </Field>
                        <Field label={t("projects.purpose")} required>
                          <textarea
                            rows={2}
                            value={newProjectPurpose}
                            onChange={(e) => setNewProjectPurpose(e.target.value)}
                            required
                            maxLength={500}
                          />
                        </Field>
                        <div className="row end gap8">
                          <button
                            type="button"
                            className="btn"
                            disabled={busy}
                            onClick={() => {
                              setCreateProjectTaskId(null);
                              setNewProjectName("");
                              setNewProjectPurpose("");
                            }}
                          >
                            {t("common.cancel")}
                          </button>
                          <button
                            type="button"
                            className="btn primary"
                            disabled={
                              busy ||
                              !newProjectName.trim() ||
                              !newProjectPurpose.trim() ||
                              !task.project_department_id ||
                              !meId
                            }
                            onClick={() => createReceivingProject(task, plan.dest_sprint_id)}
                          >
                            {busy ? <Spinner /> : null}
                            {t("sprints.rollover_create_project_confirm")}
                          </button>
                        </div>
                      </div>
                    )}
                    <Field label={t("sprints.rollover_dest_milestone")} required>
                      <select
                        value={plan?.dest_milestone_id ?? ""}
                        onChange={(e) => patchTask(task.id, { dest_milestone_id: e.target.value })}
                        required
                        disabled={!plan?.dest_project_id}
                      >
                        <option value="">
                          {plan?.dest_project_id && !milestones.length
                            ? t("sprints.rollover_no_milestones")
                            : t("sprints.rollover_pick_milestone")}
                        </option>
                        {milestones.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={t("sprints.rollover_assignee")} hint={t("sprints.rollover_assignee_hint")}>
                      <select
                        value={plan?.assignee_id ?? ""}
                        onChange={(e) => patchTask(task.id, { assignee_id: e.target.value })}
                        disabled={!plan?.dest_sprint_id}
                      >
                        <option value="">{t("task.unassigned")}</option>
                        {assigneeOptions.map((m) => (
                          <option key={m.id} value={m.id}>
                            {task.assignee_id === m.id ? t("sprints.rollover_keep_assignee", { name: m.name }) : m.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={t("sprints.rollover_reason")} required>
                      <input
                        value={plan?.reason ?? ""}
                        onChange={(e) => patchTask(task.id, { reason: e.target.value })}
                        required
                      />
                    </Field>
                  </div>
                );
              })}
            </div>
          )}

          {!!requests.length && (
            <div className="stack" style={{ gap: 8 }}>
              <div>
                <strong className="small">{t("sprints.close_requests")}</strong>
                <p className="muted tiny" style={{ margin: "4px 0 0" }}>
                  {t("sprints.close_requests_hint")}
                </p>
              </div>
              {requests.map((r) => {
                const plan = reqPlans[r.id];
                return (
                  <div key={r.id} className="panel stack" style={{ gap: 8, padding: 12 }}>
                    <strong className="small">{r.proposed_name}</strong>
                    <Field label={t("common.actions")} required>
                      <select
                        value={plan?.action ?? "reject"}
                        onChange={(e) =>
                          setReqPlans((prev) => ({
                            ...prev,
                            [r.id]: {
                              ...(prev[r.id] ?? { action: "reject" }),
                              action: e.target.value as "reject" | "transfer",
                            },
                          }))
                        }
                      >
                        <option value="reject">{t("sprints.close_req_reject")}</option>
                        <option value="transfer">{t("sprints.close_req_transfer")}</option>
                      </select>
                    </Field>
                    {plan?.action === "transfer" && (
                      <Field label={t("sprints.rollover_dest_sprint")} required>
                        <select
                          value={plan.dest_sprint_id ?? ""}
                          onChange={(e) =>
                            setReqPlans((prev) => ({
                              ...prev,
                              [r.id]: { ...prev[r.id], dest_sprint_id: e.target.value },
                            }))
                          }
                          required
                        >
                          <option value="">{t("sprints.rollover_pick_sprint")}</option>
                          {destSprints.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {!!events.length && (
            <div className="stack" style={{ gap: 8 }}>
              <div>
                <strong className="small">{t("sprints.close_events")}</strong>
                <p className="muted tiny" style={{ margin: "4px 0 0" }}>
                  {t("sprints.close_events_hint")}
                </p>
              </div>
              {events.map((ev) => {
                const plan = evPlans[ev.id];
                return (
                  <div key={ev.id} className="panel stack" style={{ gap: 8, padding: 12 }}>
                    <div className="row gap8">
                      <strong className="small grow">{ev.title}</strong>
                      <span className="muted tiny">{ev.project_name}</span>
                    </div>
                    <Field label={t("common.actions")} required>
                      <select value={plan?.action ?? "cancel"} disabled>
                        <option value="cancel">{t("sprints.close_event_cancel")}</option>
                      </select>
                    </Field>
                  </div>
                );
              })}
            </div>
          )}

          <div className="row end gap8">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !canSubmit}>
              {busy ? <Spinner /> : null}
              {t("sprints.close")}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
