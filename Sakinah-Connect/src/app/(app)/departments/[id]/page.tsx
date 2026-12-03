"use client";
import { FormEvent, use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, UserPlus } from "lucide-react";
import { useApi, post, patch, del, newKey } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";
import { useSession, useToast, useConfirm } from "@/components/providers";
import { Chip, Empty, ErrorState, Field, Menu, Modal, Spinner } from "@/components/ui";

type DeptMember = {
  member_id: string;
  display_name: string;
  email: string | null;
  is_admin: boolean;
  is_primary: boolean;
  state: string;
};

type DeptDetail = {
  id: string;
  name: string;
  description?: string;
  archived_at?: string | null;
  members: DeptMember[];
};

export default function DepartmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { t } = useT();
  const { session, isOwner } = useSession();
  const router = useRouter();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  const { data, error: err, loading, refresh } = useApi<DeptDetail>(`/departments/${id}`);
  const [editOpen, setEditOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [memberId, setMemberId] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: unassigned, refresh: refreshUnassigned } = useApi<{ items: { id: string; display_name: string; email: string | null }[] }>(
    addOpen ? "/departments/unassigned-members" : null,
  );

  useCrumbs([
    { label: t("departments.title"), href: "/settings?tab=admin&section=departments" },
    { label: data?.name || t("departments.title") },
  ]);

  useEffect(() => {
    if (session && !isOwner) router.replace("/today");
  }, [session, isOwner, router]);

  useEffect(() => {
    if (data) {
      setName(data.name);
      setDescription(data.description ?? "");
    }
  }, [data]);

  // Only people not already in any department (one department per person).
  const available = unassigned?.items ?? [];

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await patch(`/departments/${id}`, { name: name.trim(), description: description.trim() });
      toast(t("common.saved"), "success");
      setEditOpen(false);
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const archive = async () => {
    setBusy(true);
    try {
      await post(`/departments/${id}/archive`, {}, newKey());
      toast(t("departments.archived"), "success");
      router.push("/settings?tab=admin&section=departments");
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const removeDept = async () => {
    if (!data) return;
    const ok = await confirm({
      title: t("departments.delete"),
      message: t("departments.delete_confirm", { name: data.name }),
      confirmLabel: t("departments.delete"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await del(`/departments/${id}`);
      toast(t("departments.deleted"), "success");
      router.push("/settings?tab=admin&section=departments");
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
      // Department roster only — Project Owner / Sprint Admin are assigned on projects and sprints.
      await post(`/departments/${id}/members`, { member_id: memberId }, newKey());
      toast(t("departments.member_added"), "success");
      setAddOpen(false);
      setMemberId("");
      refresh();
      refreshUnassigned();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const removeMember = async (mid: string) => {
    setBusy(true);
    try {
      await del(`/departments/${id}/members/${mid}`);
      toast(t("departments.member_removed"), "success");
      refresh();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  const toggleAdmin = async (mid: string, makeAdmin: boolean) => {
    setBusy(true);
    try {
      if (makeAdmin) await post(`/departments/${id}/admins/${mid}`, {}, newKey());
      else await del(`/departments/${id}/admins/${mid}`);
      toast(t("common.saved"), "success");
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
  if (!data) return null;

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className="page-head row gap8" style={{ alignItems: "flex-start" }}>
        <div className="grow">
          <div className="row gap8" style={{ marginBottom: 6 }}>
            {data.archived_at && <Chip tone="gray">{t("departments.archived_label")}</Chip>}
          </div>
          <h1>{data.name}</h1>
          <div className="page-sub">{data.description?.trim() || t("departments.no_description")}</div>
        </div>
        {!data.archived_at && (
          <>
            <button type="button" className="btn" onClick={() => setEditOpen(true)}>
              {t("common.edit")}
            </button>
            <button type="button" className="btn primary" onClick={() => setAddOpen(true)}>
              <UserPlus size={14} /> {t("departments.add_member")}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={archive}>
              {t("departments.archive")}
            </button>
          </>
        )}
        <button type="button" className="btn danger" disabled={busy} onClick={removeDept}>
          {t("departments.delete")}
        </button>
      </div>

      <section className="stack" style={{ gap: 10 }}>
        <div className="row gap8">
          <strong className="grow">{t("departments.members")}</strong>
          <span className="muted small">{data.members.length}</span>
        </div>
        {!data.members.length && <Empty title={t("departments.no_members")} />}
        {data.members.map((m) => (
          <div key={m.member_id} className="panel row gap8" style={{ padding: 12, alignItems: "center" }}>
            <div className="grow">
              <strong>{m.display_name}</strong>
              <div className="muted small">{m.email || m.state}</div>
            </div>
            {m.is_admin && <Chip tone="lime">{t("departments.admin")}</Chip>}
            {!data.archived_at && (
              <Menu
                label={t("departments.member_actions")}
                trigger={
                  <span className={`btn${busy ? " disabled" : ""}`} aria-hidden>
                    {t("common.edit")}
                  </span>
                }
                items={[
                  {
                    key: "admin",
                    label: m.is_admin ? t("departments.remove_admin") : t("departments.make_admin"),
                    onSelect: () => toggleAdmin(m.member_id, !m.is_admin),
                  },
                  {
                    key: "remove",
                    label: t("departments.remove_member"),
                    onSelect: () => removeMember(m.member_id),
                    danger: true,
                  },
                ]}
              />
            )}
          </div>
        ))}
      </section>

      <Modal open={editOpen} title={t("departments.edit")} onClose={() => setEditOpen(false)} small>
        <form className="stack" style={{ gap: 12 }} onSubmit={save}>
          <Field label={t("departments.name")} required>
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
          </Field>
          <Field label={t("departments.description")}>
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
          </Field>
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setEditOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !name.trim()}>
              {t("common.save")}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={addOpen} title={t("departments.add_member")} onClose={() => setAddOpen(false)} small>
        <form className="stack" style={{ gap: 12 }} onSubmit={addMember}>
          <Field label={t("departments.pick_member")} required>
            <select value={memberId} onChange={(e) => setMemberId(e.target.value)} required>
              <option value="">{t("departments.pick_member")}</option>
              {available.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                  {m.email ? ` (${m.email})` : ""}
                </option>
              ))}
            </select>
          </Field>
          {!available.length && <p className="muted small">{t("departments.no_candidates")}</p>}
          <p className="muted tiny">{t("departments.add_member_hint")}</p>
          <div className="row end gap8">
            <button type="button" className="btn" onClick={() => setAddOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn primary" disabled={busy || !memberId}>
              <Plus size={14} /> {t("departments.add_member")}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
