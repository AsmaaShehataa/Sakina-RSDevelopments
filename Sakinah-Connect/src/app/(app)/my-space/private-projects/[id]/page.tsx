"use client";

import { useCallback, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Link2, Plus, Trash2 } from "lucide-react";
import type { JSONContent } from "@tiptap/react";
import { del, invalidateAll, newKey, patch, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { BlockNotesEditor } from "@/components/block-notes-editor";
import { openTask } from "@/components/task-panel";
import {
  Chip,
  Empty,
  ErrorState,
  Field,
  Modal,
  Spinner,
  StageChip,
  StageMenu,
} from "@/components/ui";
import { STAGES, type Stage } from "@/lib/shared/constants";

type PersonalProject = {
  id: string;
  name: string;
  purpose: string;
  status: string;
  accent: string;
  notes_doc: JSONContent;
  version: number;
  task_total: number;
  task_done: number;
  linked_total: number;
};

type PersonalTask = {
  id: string;
  title: string;
  stage: Stage;
  priority: number;
  due_date: string | null;
  version: number;
  key: string;
  source: "personal";
};

type LinkedTask = {
  id: string;
  key: string;
  title: string;
  stage: Stage;
  project_name: string | null;
  sprint_name: string | null;
  source: "workspace";
};

export default function PrivateProjectDetailPage() {
  const { t } = useT();
  const params = useParams();
  const id = String(params.id);
  const router = useRouter();
  const { session } = useSession();
  const { toast, error } = useToast();
  const confirm = useConfirm();

  const { data, error: loadError, loading, refresh } = useApi<{
    project: PersonalProject;
    personal_tasks: PersonalTask[];
    linked_tasks: LinkedTask[];
  }>(`/personal-projects/${id}`);

  const project = data?.project;
  useCrumbs([
    { label: t("nav.my_space") },
    { label: t("my_space.private_projects.title"), href: "/my-space/private-projects" },
    { label: project?.name ?? "…" },
  ]);

  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const assigned = useApi<{ items: LinkedTask[] }>("/tasks?scope=assigned&limit=200&sort=updated");
  const linkedIds = useMemo(() => new Set((data?.linked_tasks ?? []).map((x) => x.id)), [data?.linked_tasks]);
  const linkable = useMemo(
    () => (assigned.data?.items ?? []).filter((x) => !linkedIds.has(x.id)),
    [assigned.data?.items, linkedIds],
  );

  const createTask = async () => {
    const title = taskTitle.trim();
    if (!title || !project) return;
    setBusy(true);
    try {
      await post("/personal-tasks", { title, personal_project_id: project.id }, newKey());
      invalidateAll();
      setTaskTitle("");
      setNewTaskOpen(false);
      refresh();
      toast(t("my_space.tasks.personal_created"), "success");
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const linkTask = async (taskId: string) => {
    setBusy(true);
    try {
      await post(`/personal-projects/${id}/links`, { workspace_task_id: taskId }, newKey());
      invalidateAll();
      refresh();
      setLinkOpen(false);
      toast(t("my_space.projects.linked"), "success");
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const unlink = async (taskId: string) => {
    try {
      await del(`/personal-projects/${id}/links/${taskId}`);
      invalidateAll();
      refresh();
    } catch (e) {
      error(e);
    }
  };

  const setPersonalStage = async (task: PersonalTask, to: Stage) => {
    try {
      await patch(`/personal-tasks/${task.id}`, { expected_version: task.version, stage: to });
      invalidateAll();
      refresh();
    } catch (e) {
      error(e);
    }
  };

  const removeProject = async () => {
    if (!project) return;
    const ok = await confirm({
      title: t("my_space.projects.delete"),
      message: t("my_space.projects.delete_confirm", { name: project.name }),
      confirmLabel: t("my_space.projects.delete"),
      danger: true,
    });
    if (!ok) return;
    try {
      await del(`/personal-projects/${project.id}`);
      invalidateAll();
      toast(t("my_space.projects.deleted"), "success");
      router.push("/my-space/private-projects");
    } catch (e) {
      error(e);
    }
  };

  const onSaveNotes = useCallback(
    async (doc: JSONContent, expectedVersion: number) => {
      const res = await patch<{ project: PersonalProject }>(`/personal-projects/${id}`, {
        expected_version: expectedVersion,
        notes_doc: doc,
      });
      invalidateAll();
      return { version: res.project.version };
    },
    [id],
  );

  if (loading && !data) return <Spinner />;
  if (loadError) return <ErrorState message={loadError.message} onRetry={refresh} />;
  if (!project) return null;

  return (
    <div className="page stack ms-atelier" style={{ gap: 20 }}>
      <div className="page-head project-head">
        <div className="ms-project-detail-title">
          <span className="ms-project-accent-bar" style={{ background: project.accent }} />
          <div>
            <h1>{project.name}</h1>
            {project.purpose ? <p className="page-sub">{project.purpose}</p> : null}
          </div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn" onClick={() => setLinkOpen(true)}>
            <Link2 size={15} /> {t("my_space.projects.link_task")}
          </button>
          <button type="button" className="btn primary" onClick={() => setNewTaskOpen(true)}>
            <Plus size={15} /> {t("my_space.tasks.new_personal")}
          </button>
          <button type="button" className="btn" onClick={() => void removeProject()} aria-label={t("my_space.projects.delete")}>
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <section className="ms-project-section">
        <div className="ms-section-head">
          <h2>{t("my_space.projects.personal_tasks")}</h2>
          <Chip tone="gray">{data?.personal_tasks.length ?? 0}</Chip>
        </div>
        {(data?.personal_tasks.length ?? 0) === 0 ? (
          <Empty title={t("my_space.projects.no_personal_tasks")} hint={t("my_space.projects.no_personal_tasks_hint")} />
        ) : (
          <ul className="ms-task-list">
            {data!.personal_tasks.map((task) => (
              <li key={task.id} className="ms-task-row">
                <span className="ms-task-title grow">{task.title}</span>
                <StageMenu
                  stage={task.stage}
                  role={(session?.me.role as any) || "employee"}
                  freeMove
                  stages={[...STAGES]}
                  onSelect={(to) => void setPersonalStage(task, to)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ms-project-section">
        <div className="ms-section-head">
          <h2>{t("my_space.projects.linked_tasks")}</h2>
          <Chip tone="lime">{data?.linked_tasks.length ?? 0}</Chip>
        </div>
        {(data?.linked_tasks.length ?? 0) === 0 ? (
          <Empty title={t("my_space.projects.no_linked")} hint={t("my_space.projects.no_linked_hint")} />
        ) : (
          <ul className="ms-task-list">
            {data!.linked_tasks.map((task) => (
              <li key={task.id} className="ms-task-row">
                <button type="button" className="ms-task-open grow" onClick={() => openTask(router, task.key)}>
                  <span className="ms-task-title">{task.title}</span>
                  {task.project_name ? <span className="muted tiny">{task.project_name}</span> : null}
                </button>
                <button type="button" className="task-hover-open" onClick={() => openTask(router, task.key)}>
                  {t("sprint_board.open")}
                </button>
                <StageChip stage={task.stage} />
                <button type="button" className="btn" onClick={() => void unlink(task.id)} title={t("my_space.projects.unlink")}>
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ms-project-section">
        <h2>{t("my_space.projects.notes")}</h2>
        <BlockNotesEditor
          doc={project.notes_doc}
          version={project.version}
          canEdit
          onSave={onSaveNotes}
          placeholder={t("task.notes.placeholder")}
        />
      </section>

      <Modal open={newTaskOpen} onClose={() => !busy && setNewTaskOpen(false)} title={t("my_space.tasks.new_personal")} small>
        <div className="stack" style={{ gap: 12 }}>
          <Field label={t("my_space.tasks.title_field")} required>
            <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} autoFocus />
          </Field>
          <div className="row end" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={() => setNewTaskOpen(false)} disabled={busy}>
              {t("common.cancel")}
            </button>
            <button type="button" className="btn primary" disabled={busy || !taskTitle.trim()} onClick={() => void createTask()}>
              {t("common.create")}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={linkOpen} onClose={() => !busy && setLinkOpen(false)} title={t("my_space.projects.link_task")} wide>
        <div className="stack" style={{ gap: 8, maxHeight: 360, overflow: "auto" }}>
          {linkable.length === 0 ? (
            <p className="muted">{t("my_space.projects.no_linkable")}</p>
          ) : (
            linkable.map((task) => (
              <button
                key={task.id}
                type="button"
                className="ms-link-pick"
                disabled={busy}
                onClick={() => void linkTask(task.id)}
              >
                <span>{task.title}</span>
              </button>
            ))
          )}
        </div>
      </Modal>
    </div>
  );
}
