"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ListTodo, Plus } from "lucide-react";
import { del, invalidateAll, newKey, patch, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useSession, useToast } from "@/components/providers";
import { TaskViews } from "@/components/task-views";
import { openTask } from "@/components/task-panel";
import {
  Empty,
  ErrorState,
  Field,
  Modal,
  Spinner,
  StageChip,
  StageMenu,
  Tabs,
} from "@/components/ui";
import { STAGES, type Stage } from "@/lib/shared/constants";

type Tab = "assigned" | "personal" | "all";

type PersonalTask = {
  id: string;
  source: "personal";
  title: string;
  stage: Stage;
  priority: number;
  due_date: string | null;
  personal_project_id: string | null;
  personal_project_name: string | null;
  version: number;
  key: string;
  updated_at: string;
};

type FeedItem = PersonalTask | {
  id: string;
  source: "workspace";
  key: string;
  title: string;
  stage: Stage;
  project_name?: string | null;
  sprint_name?: string | null;
  assignee_name?: string | null;
  updated_at: string;
  version: number;
};

type PersonalProject = { id: string; name: string };

export default function MySpaceTasksPage() {
  const { t } = useT();
  const router = useRouter();
  const { session } = useSession();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  useCrumbs([{ label: t("nav.my_space") }, { label: t("my_space.tasks.title") }]);

  const [tab, setTab] = useState<Tab>("assigned");
  const [newOpen, setNewOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const projects = useApi<{ items: PersonalProject[] }>("/personal-projects");
  const personal = useApi<{ items: PersonalTask[] }>(tab === "personal" || tab === "all" ? "/personal-tasks" : null);
  const allFeed = useApi<{ items: FeedItem[] }>(tab === "all" ? "/my-space/tasks?tab=all" : null);

  const createPersonal = async () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await post(
        "/personal-tasks",
        {
          title: trimmed,
          personal_project_id: projectId || null,
        },
        newKey(),
      );
      invalidateAll();
      setTitle("");
      setProjectId("");
      setNewOpen(false);
      personal.refresh?.();
      allFeed.refresh?.();
      toast(t("my_space.tasks.personal_created"), "success");
      if (tab === "assigned") setTab("personal");
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const setStage = async (task: PersonalTask, to: Stage) => {
    try {
      await patch(`/personal-tasks/${task.id}`, { expected_version: task.version, stage: to });
      invalidateAll();
      personal.refresh();
      allFeed.refresh();
    } catch (e) {
      error(e);
    }
  };

  const removePersonal = async (task: PersonalTask) => {
    const ok = await confirm({
      title: t("my_space.tasks.delete_personal"),
      message: t("my_space.tasks.delete_personal_confirm", { title: task.title }),
      confirmLabel: t("common.delete"),
      danger: true,
    });
    if (!ok) return;
    try {
      await del(`/personal-tasks/${task.id}`);
      invalidateAll();
      personal.refresh();
      allFeed.refresh();
    } catch (e) {
      error(e);
    }
  };

  const personalItems = personal.data?.items ?? [];
  const feedItems = allFeed.data?.items ?? [];

  const groupedPersonal = useMemo(() => {
    const map = new Map<string, PersonalTask[]>();
    for (const task of personalItems) {
      const key = task.personal_project_name || t("my_space.tasks.ungrouped");
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(task);
    }
    return [...map.entries()];
  }, [personalItems, t]);

  return (
    <div className="page stack ms-atelier" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <h1>{t("my_space.tasks.title")}</h1>
          <p className="page-sub">{t("my_space.tasks.subtitle")}</p>
        </div>
        <button type="button" className="btn primary" onClick={() => setNewOpen(true)}>
          <Plus size={16} /> {t("my_space.tasks.new_personal")}
        </button>
      </div>

      <Tabs
        label={t("my_space.tasks.title")}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "assigned", label: t("my_space.tasks.tab_assigned") },
          { id: "personal", label: t("my_space.tasks.tab_personal") },
          { id: "all", label: t("my_space.tasks.tab_all") },
        ]}
      />

      {tab === "assigned" ? (
        <TaskViews
          key="assigned"
          query="scope=assigned&limit=200&sort=updated"
          defaultView="list"
          listGroupBy="stage"
          groupModes={["stage", "assignee", "project", "sprint"]}
          notionToolbar
          emptyTitle={t("my_space.tasks.assigned_empty")}
          emptyHint={t("my_space.tasks.assigned_empty_hint")}
        />
      ) : null}

      {tab === "personal" ? (
        <div className="stack" style={{ gap: 12 }}>
          {personal.error ? <ErrorState message={personal.error.message} onRetry={personal.refresh} /> : null}
          {personal.loading && !personal.data ? <Spinner /> : null}
          {!personal.loading && personalItems.length === 0 ? (
            <Empty
              icon={<ListTodo size={28} />}
              title={t("my_space.tasks.personal_empty")}
              hint={t("my_space.tasks.personal_empty_hint")}
              action={
                <button type="button" className="btn primary" onClick={() => setNewOpen(true)}>
                  <Plus size={16} /> {t("my_space.tasks.new_personal")}
                </button>
              }
            />
          ) : null}
          {groupedPersonal.map(([group, tasks]) => (
            <section key={group} className="ms-project-section">
              <div className="ms-section-head">
                <h2>{group}</h2>
                <span className="muted tiny">{tasks.length}</span>
              </div>
              <ul className="ms-task-list">
                {tasks.map((task) => (
                  <li key={task.id} className="ms-task-row">
                    <span className="ms-task-title grow">{task.title}</span>
                    <StageMenu
                      stage={task.stage}
                      role={(session?.me.role as any) || "employee"}
                      freeMove
                      stages={[...STAGES]}
                      onSelect={(to) => void setStage(task, to)}
                    />
                    <button type="button" className="btn" onClick={() => void removePersonal(task)}>
                      {t("common.delete")}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : null}

      {tab === "all" ? (
        <div className="stack" style={{ gap: 8 }}>
          {allFeed.error ? <ErrorState message={allFeed.error.message} onRetry={allFeed.refresh} /> : null}
          {allFeed.loading && !allFeed.data ? <Spinner /> : null}
          {!allFeed.loading && feedItems.length === 0 ? (
            <Empty title={t("my_space.tasks.all_empty")} hint={t("my_space.tasks.all_empty_hint")} />
          ) : null}
          <ul className="ms-task-list">
            {feedItems.map((item) =>
              item.source === "workspace" ? (
                <li key={`w-${item.id}`} className="ms-task-row">
                  <button type="button" className="ms-task-open grow" onClick={() => openTask(router, item.key)}>
                    <span className="chip tiny lime">{t("my_space.tasks.source_workspace")}</span>
                    <span className="ms-task-title">{item.title}</span>
                    {item.project_name ? <span className="muted tiny">{item.project_name}</span> : null}
                  </button>
                  <button type="button" className="task-hover-open" onClick={() => openTask(router, item.key)}>
                    {t("sprint_board.open")}
                  </button>
                  <StageChip stage={item.stage} />
                </li>
              ) : (
                <li key={`p-${item.id}`} className="ms-task-row">
                  <span className="chip tiny">{t("my_space.tasks.source_personal")}</span>
                  <span className="ms-task-title grow">{item.title}</span>
                  {(item as PersonalTask).personal_project_name ? (
                    <span className="muted tiny">{(item as PersonalTask).personal_project_name}</span>
                  ) : null}
                  <StageMenu
                    stage={item.stage}
                    role={(session?.me.role as any) || "employee"}
                    freeMove
                    stages={[...STAGES]}
                    onSelect={(to) => void setStage(item as PersonalTask, to)}
                  />
                </li>
              ),
            )}
          </ul>
        </div>
      ) : null}

      <Modal open={newOpen} onClose={() => !busy && setNewOpen(false)} title={t("my_space.tasks.new_personal")} small>
        <div className="stack" style={{ gap: 12 }}>
          <Field label={t("my_space.tasks.title_field")} required>
            <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </Field>
          <Field label={t("my_space.tasks.personal_project")}>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">{t("my_space.tasks.no_project")}</option>
              {(projects.data?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="row end" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={() => setNewOpen(false)} disabled={busy}>
              {t("common.cancel")}
            </button>
            <button type="button" className="btn primary" disabled={busy || !title.trim()} onClick={() => void createPersonal()}>
              {t("common.create")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
