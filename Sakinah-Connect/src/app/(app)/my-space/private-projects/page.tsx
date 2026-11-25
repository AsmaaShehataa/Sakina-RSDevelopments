"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderKanban, Plus } from "lucide-react";
import { invalidateAll, newKey, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useToast } from "@/components/providers";
import { Empty, ErrorState, Field, Modal, Spinner, TaskProgress } from "@/components/ui";

type PersonalProject = {
  id: string;
  name: string;
  purpose: string;
  status: string;
  accent: string;
  task_total: number;
  task_done: number;
  linked_total: number;
  updated_at: string;
};

export default function PrivateProjectsPage() {
  const { t } = useT();
  const router = useRouter();
  const { toast, error } = useToast();
  useCrumbs([{ label: t("nav.my_space") }, { label: t("my_space.private_projects.title") }]);

  const { data, error: loadError, loading, refresh } = useApi<{ items: PersonalProject[] }>("/personal-projects");
  const items = data?.items ?? [];
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const p = await post<PersonalProject>(
        "/personal-projects",
        { name: trimmed, purpose: purpose.trim() || undefined },
        newKey(),
      );
      invalidateAll();
      setOpen(false);
      setName("");
      setPurpose("");
      toast(t("my_space.projects.created"), "success");
      router.push(`/my-space/private-projects/${p.id}`);
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const sorted = useMemo(
    () => [...items].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))),
    [items],
  );

  return (
    <div className="page stack ms-atelier" style={{ gap: 16 }}>
      <div className="page-head">
        <div>
          <h1>{t("my_space.private_projects.title")}</h1>
          <p className="page-sub">{t("my_space.projects.subtitle")}</p>
        </div>
        <button type="button" className="btn primary" onClick={() => setOpen(true)}>
          <Plus size={16} /> {t("my_space.projects.new")}
        </button>
      </div>

      {loadError ? <ErrorState message={loadError.message} onRetry={refresh} /> : null}
      {loading && !data ? <Spinner /> : null}

      {!loading && !loadError && sorted.length === 0 ? (
        <Empty
          icon={<FolderKanban size={28} />}
          title={t("my_space.projects.empty_title")}
          hint={t("my_space.projects.empty_hint")}
          action={
            <button type="button" className="btn primary" onClick={() => setOpen(true)}>
              <Plus size={16} /> {t("my_space.projects.new")}
            </button>
          }
        />
      ) : null}

      {sorted.length > 0 ? (
        <div className="ms-project-grid">
          {sorted.map((p) => (
            <Link key={p.id} href={`/my-space/private-projects/${p.id}`} className="ms-project-card">
              <span className="ms-project-accent" style={{ background: p.accent || "#111310" }} />
              <div className="ms-project-card-body">
                <div className="ms-project-card-top">
                  <h2>{p.name}</h2>
                  <span className="chip tiny">{t(`my_space.projects.status.${p.status}`)}</span>
                </div>
                {p.purpose ? <p className="muted small ms-project-purpose">{p.purpose}</p> : null}
                <div className="ms-project-card-meta">
                  <TaskProgress done={p.task_done} total={p.task_total} />
                  <span className="muted tiny">
                    {t("my_space.projects.counts", { tasks: p.task_total, linked: p.linked_total })}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : null}

      <Modal open={open} onClose={() => !busy && setOpen(false)} title={t("my_space.projects.new")} small>
        <div className="stack" style={{ gap: 12 }}>
          <Field label={t("my_space.projects.name")} required>
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={120} />
          </Field>
          <Field label={t("my_space.projects.purpose")}>
            <textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={3} maxLength={2000} />
          </Field>
          <div className="row end" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={() => setOpen(false)} disabled={busy}>
              {t("common.cancel")}
            </button>
            <button type="button" className="btn primary" onClick={() => void create()} disabled={busy || !name.trim()}>
              {t("common.create")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
