"use client";
import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, MoreHorizontal } from "lucide-react";
import { useApi, post, del, newKey } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useSession, useToast, useConfirm } from "@/components/providers";
import { Chip, Empty, ErrorState, Field, Menu, Modal, Spinner } from "@/components/ui";

type Dept = {
  id: string;
  name: string;
  description?: string;
  member_count: number;
  admin_count: number;
  archived_at?: string | null;
};

export default function DepartmentsPage() {
  const { t } = useT();
  const { session, isOwner } = useSession();
  const router = useRouter();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const { data, error: err, loading, refresh } = useApi<{ items: Dept[] }>("/departments");

  useCrumbs([{ label: t("departments.title") }]);

  useEffect(() => {
    if (session && !isOwner) router.replace("/today");
  }, [session, isOwner, router]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const row = await post<{ id: string }>("/departments", { name }, newKey());
      toast(t("departments.created"), "success");
      setOpen(false);
      setName("");
      refresh();
      if (row?.id) router.push(`/departments/${row.id}`);
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const archive = async (id: string) => {
    setBusy(true);
    try {
      await post(`/departments/${id}/archive`, {}, newKey());
      toast(t("departments.archived"), "success");
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (d: Dept) => {
    const ok = await confirm({
      title: t("departments.delete"),
      message: t("departments.delete_confirm", { name: d.name }),
      confirmLabel: t("departments.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/departments/${d.id}`);
      toast(t("departments.deleted"), "success");
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  if (session && !isOwner) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (loading && !data) {
    return (
      <div className="center-fill">
        <Spinner size={20} />
      </div>
    );
  }
  if (err) return <ErrorState message={err.message} onRetry={refresh} />;

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head row gap8">
        <div className="grow">
          <h1>{t("departments.title")}</h1>
          <div className="page-sub">{t("departments.subtitle")}</div>
        </div>
        <button type="button" className="btn primary" onClick={() => setOpen(true)}>
          {t("departments.new")}
        </button>
      </div>

      <div className="stack" style={{ gap: 10 }}>
        {data?.items.map((d) => (
          <div key={d.id} className="panel row gap8" style={{ padding: 14, alignItems: "center" }}>
            <Link
              href={`/departments/${d.id}`}
              className="grow row gap8"
              style={{ textDecoration: "none", color: "inherit", alignItems: "center", minWidth: 0 }}
            >
              <div className="grow" style={{ minWidth: 0 }}>
                <strong>{d.name}</strong>
                <div className="muted small">
                  {t("departments.counts", { members: d.member_count, admins: d.admin_count })}
                </div>
              </div>
              <ChevronRight size={16} className="muted" />
            </Link>
            {d.archived_at && <Chip tone="gray">{t("departments.archived_label")}</Chip>}
            <Menu
              label={t("departments.actions")}
              trigger={
                <span className={`btn${busy ? " disabled" : ""}`} aria-hidden>
                  <MoreHorizontal size={16} />
                </span>
              }
              items={[
                { key: "open", label: t("departments.open"), onSelect: () => router.push(`/departments/${d.id}`) },
                ...(!d.archived_at
                  ? ([
                      { key: "members", label: t("departments.manage_members"), onSelect: () => router.push(`/departments/${d.id}`) },
                      { key: "archive", label: t("departments.archive"), onSelect: () => archive(d.id), danger: true },
                    ] as const)
                  : []),
                { key: "delete", label: t("departments.delete"), onSelect: () => remove(d), danger: true },
              ]}
            />
          </div>
        ))}
        {!data?.items.length && <Empty title={t("departments.none")} />}
      </div>

      <Modal open={open} title={t("departments.new")} onClose={() => setOpen(false)} small>
        <form className="stack" style={{ gap: 12 }} onSubmit={create}>
          <Field label={t("departments.name")}>
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
          </Field>
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !name.trim()}>
              {t("common.create")}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
