"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError, get, invalidateAll, newKey, post } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { CLASSIFICATIONS, PRIORITIES, PROJECT_TYPES, type Classification, type Priority, type ProjectType } from "@/lib/shared/constants";
import { useSession, useToast } from "./providers";
import { Field, Modal, Spinner } from "./ui";

type ProjectOpt = { id: string; name: string; key_prefix: string };
type MilestoneOpt = { id: string; title: string };

export function NewProjectModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (p: any) => void }) {
  const { t } = useT();
  const { session } = useSession();
  const { error, toast } = useToast();
  const [name, setName] = useState("");
  const [prefix, setPrefix] = useState("");
  const [type, setType] = useState<ProjectType>("internal_software");
  const [purpose, setPurpose] = useState("");
  const [busy, setBusy] = useState(false);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setName("");
      setPrefix("");
      setType("internal_software");
      setPurpose("");
      setFieldErr({});
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFieldErr({});
    try {
      const body: Record<string, unknown> = { name: name.trim(), type, purpose: purpose.trim() };
      if (prefix.trim()) body.key_prefix = prefix.trim().toUpperCase();
      if (session?.me.id) body.assignee_id = session.me.id;
      const p = await post("/projects", body, newKey());
      toast(t("projects.created"), "success");
      invalidateAll();
      onCreated?.(p);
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
    <Modal open={open} onClose={onClose} title={t("projects.new")}>
      <form onSubmit={submit}>
        <Field label={t("projects.name")} required error={fieldErr.name}>
          <input value={name} onChange={(e) => setName(e.target.value)} required autoFocus maxLength={160} />
        </Field>
        <Field label={t("projects.key_prefix")} hint={t("projects.key_prefix_hint")} error={fieldErr.key_prefix}>
          <input value={prefix} onChange={(e) => setPrefix(e.target.value.toUpperCase())} maxLength={6} placeholder="HR" style={{ textTransform: "uppercase" }} />
        </Field>
        <Field label={t("projects.type_label")} required>
          <select value={type} onChange={(e) => setType(e.target.value as ProjectType)}>
            {PROJECT_TYPES.map((pt) => (
              <option key={pt} value={pt}>
                {t(`projects.type.${pt}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("projects.purpose")} required error={fieldErr.purpose}>
          <textarea rows={3} value={purpose} onChange={(e) => setPurpose(e.target.value)} required maxLength={500} />
        </Field>
        <div className="row end gap8">
          <button type="button" className="btn" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={busy || !name.trim() || !purpose.trim()}>
            {busy ? <Spinner /> : null}
            {t("common.create")}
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
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  projectId?: string;
  milestoneId?: string;
  onCreated?: (task: any) => void;
}) {
  const { t } = useT();
  const { session } = useSession();
  const { error, toast } = useToast();
  const [projects, setProjects] = useState<ProjectOpt[]>([]);
  const [milestones, setMilestones] = useState<MilestoneOpt[]>([]);
  const [pid, setPid] = useState(projectId ?? "");
  const [mid, setMid] = useState(milestoneId ?? "");
  const [title, setTitle] = useState("");
  const [expected, setExpected] = useState("");
  const [priority, setPriority] = useState<Priority>("normal");
  const [classification, setClassification] = useState<Classification | "">("");
  const [assignee, setAssignee] = useState(session?.me.id ?? "");
  const [due, setDue] = useState("");
  const [useExpected, setUseExpected] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setExpected("");
    setPriority("normal");
    setClassification("");
    setAssignee(session?.me.id ?? "");
    setDue("");
    setUseExpected(true);
    setPid(projectId ?? "");
    setMid(milestoneId ?? "");
    if (!projectId) {
      get<{ items: ProjectOpt[] }>("/projects").then((r) => setProjects(r.items)).catch(() => setProjects([]));
    }
  }, [open, projectId, milestoneId, session?.me.id]);

  useEffect(() => {
    if (!open || !pid) {
      setMilestones([]);
      return;
    }
    get<{ milestones: MilestoneOpt[] }>(`/projects/${pid}`)
      .then((r) => {
        setMilestones(r.milestones);
        if (milestoneId && r.milestones.some((m) => m.id === milestoneId)) setMid(milestoneId);
        else if (!r.milestones.some((m) => m.id === mid)) setMid(r.milestones[0]?.id ?? "");
      })
      .catch(() => setMilestones([]));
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

  const members = (session?.members ?? []).filter((m) => m.state === "active");

  return (
    <Modal open={open} onClose={onClose} title={t("task.new")} wide>
      <form onSubmit={submit}>
        {!projectId && (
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
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">{t("task.unassigned")}</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("task.priority")}>
            <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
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
