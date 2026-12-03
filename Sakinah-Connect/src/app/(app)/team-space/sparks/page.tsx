"use client";
import { useMemo, useState } from "react";
import { ChevronUp, LayoutGrid, List, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { useT } from "@/lib/client/i18n";
import { api, useApi } from "@/lib/client/api";
import { useCrumbs } from "@/components/shell";
import { useConfirm, useToast } from "@/components/providers";
import { Avatar, Chip, Empty, ErrorState, Field, Modal, Spinner } from "@/components/ui";
import { fmtDate } from "@/lib/shared/format";
import s from "./sparks.module.css";

type Status = "new" | "exploring" | "planned" | "shipped" | "parked";
type Spark = {
  id: string; title: string; body: string; status: Status; author_id: string; author_name: string;
  scope: null | { kind: "department" | "team" | "project"; id: string; name: string };
  votes: number; my_vote: boolean; created_at: string; can_edit: boolean; can_status: boolean; can_delete: boolean;
};
type Named = { id: string; name: string };
type Data = {
  items: Spark[]; statuses: Status[]; can_moderate: boolean;
  scopes: { departments: Named[]; teams: Named[]; projects: Named[] };
};
const TONE: Record<Status, "gray" | "blue" | "purple" | "green" | "amber"> = { new: "gray", exploring: "blue", planned: "purple", shipped: "green", parked: "amber" };

function SparkForm({ open, onClose, spark, scopes, onSaved }: {
  open: boolean; onClose: () => void; spark: Spark | null; scopes: Data["scopes"]; onSaved: () => void;
}) {
  const { t } = useT();
  const { toast, error } = useToast();
  const [title, setTitle] = useState(spark?.title ?? "");
  const [body, setBody] = useState(spark?.body ?? "");
  const [scope, setScope] = useState("none");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!title.trim()) return;
    setBusy(true);
    try {
      if (spark) {
        await api("PATCH", `/sparks/${encodeURIComponent(spark.id)}`, { title: title.trim(), body });
        toast(t("sparks.saved"), "success");
      } else {
        const payload: Record<string, unknown> = { title: title.trim(), body };
        const [kind, id] = scope.split(":");
        if (kind === "department") payload.department_id = id;
        if (kind === "team") payload.team_id = id;
        if (kind === "project") payload.project_id = id;
        await api("POST", "/sparks", payload);
        toast(t("sparks.created"), "success");
      }
      onSaved();
      onClose();
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={spark ? t("sparks.edit") : t("sparks.new")}>
      <div className={s.formGrid}>
        <Field label={t("sparks.form.title")} required>
          <input autoFocus maxLength={160} value={title} placeholder={t("sparks.form.title_ph")} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t("sparks.form.body")}>
          <textarea className={s.textarea} maxLength={4000} value={body} placeholder={t("sparks.form.body_ph")} onChange={(e) => setBody(e.target.value)} />
        </Field>
        {!spark && (scopes.departments.length + scopes.teams.length + scopes.projects.length > 0) && (
          <Field label={t("sparks.form.scope")}>
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="none">{t("sparks.form.scope_all")}</option>
              {scopes.departments.map((x) => <option key={x.id} value={`department:${x.id}`}>{t("sparks.form.scope_dept", { name: x.name })}</option>)}
              {scopes.teams.map((x) => <option key={x.id} value={`team:${x.id}`}>{t("sparks.form.scope_team", { name: x.name })}</option>)}
              {scopes.projects.map((x) => <option key={x.id} value={`project:${x.id}`}>{t("sparks.form.scope_project", { name: x.name })}</option>)}
            </select>
          </Field>
        )}
        <div className={s.formActions}>
          <button type="button" className="btn" onClick={onClose}>{t("sparks.form.cancel")}</button>
          <button type="button" className="btn primary" disabled={busy || !title.trim()} onClick={save}>
            {spark ? t("sparks.form.save") : t("sparks.form.create")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function SparksPage() {
  const { t } = useT();
  const { toast, error } = useToast();
  const confirm = useConfirm();
  useCrumbs([{ label: t("nav.team_space"), href: "/team-space" }, { label: t("nav.sparks") }]);
  const { data, error: loadErr, loading, refresh, reload } = useApi<Data>("/sparks");
  const [view, setView] = useState<"list" | "board">("list");
  const [sort, setSort] = useState<"top" | "new">("top");
  const [filter, setFilter] = useState<"all" | Status>("all");
  const [form, setForm] = useState<{ spark: Spark | null; key: number } | null>(null);

  const sorted = useMemo(() => {
    const items = [...(data?.items ?? [])];
    items.sort((a, b) => sort === "top"
      ? b.votes - a.votes || +new Date(b.created_at) - +new Date(a.created_at)
      : +new Date(b.created_at) - +new Date(a.created_at));
    return items;
  }, [data, sort]);

  async function vote(sp: Spark) {
    try {
      await api(sp.my_vote ? "DELETE" : "POST", `/sparks/${encodeURIComponent(sp.id)}/vote`);
      refresh();
    } catch (e) { error(e); }
  }
  async function setStatus(sp: Spark, status: Status) {
    try {
      await api("PATCH", `/sparks/${encodeURIComponent(sp.id)}`, { status });
      refresh();
    } catch (e) { error(e); refresh(); }
  }
  async function remove(sp: Spark) {
    if (!(await confirm({ title: t("sparks.delete_title"), message: t("sparks.delete_msg"), confirmLabel: t("sparks.delete"), danger: true }))) return;
    try {
      await api("DELETE", `/sparks/${encodeURIComponent(sp.id)}`);
      toast(t("sparks.deleted"), "success");
      refresh();
    } catch (e) { error(e); }
  }

  if (loading && !data) return <div className="center-fill"><Spinner size={20} /></div>;
  if (loadErr && !data) return <ErrorState message={loadErr.message} onRetry={reload} />;
  if (!data) return null;

  const counts = Object.fromEntries(data.statuses.map((st) => [st, data.items.filter((i) => i.status === st).length])) as Record<Status, number>;
  const shown = filter === "all" ? sorted : sorted.filter((i) => i.status === filter);

  const card = (sp: Spark) => (
    <article key={sp.id} className={s.card}>
      <button type="button" className={`${s.vote}${sp.my_vote ? ` ${s.voteOn}` : ""}`} aria-pressed={sp.my_vote}
        aria-label={sp.my_vote ? t("sparks.unvote") : t("sparks.vote")} title={sp.my_vote ? t("sparks.unvote") : t("sparks.vote")} onClick={() => vote(sp)}>
        <ChevronUp size={16} />
        <span className={s.voteN}>{sp.votes}</span>
      </button>
      <div className={s.main}>
        <div className={s.titleRow}>
          <span className={s.title}>{sp.title}</span>
          {sp.scope && <Chip>{sp.scope.name}</Chip>}
        </div>
        {sp.body.trim() && <div className={s.body}>{sp.body}</div>}
        <div className={s.meta}>
          <Avatar name={sp.author_name} size={18} />
          <span>{t("sparks.by", { name: sp.author_name })}</span>
          <span>·</span>
          <span>{fmtDate(sp.created_at)}</span>
        </div>
      </div>
      <div className={s.side}>
        {sp.can_status ? (
          <select className={s.statusSel} value={sp.status} aria-label={t("sparks.status.change")} onChange={(e) => setStatus(sp, e.target.value as Status)}>
            {data.statuses.map((st) => <option key={st} value={st}>{t(`sparks.status.${st}`)}</option>)}
          </select>
        ) : (
          <Chip tone={TONE[sp.status]}>{t(`sparks.status.${sp.status}`)}</Chip>
        )}
        {sp.can_edit && <button type="button" className={s.iconBtn} aria-label={t("sparks.edit")} title={t("sparks.edit")} onClick={() => setForm({ spark: sp, key: Date.now() })}><Pencil size={14} /></button>}
        {sp.can_delete && <button type="button" className={s.iconBtn} aria-label={t("sparks.delete")} title={t("sparks.delete")} onClick={() => remove(sp)}><Trash2 size={14} /></button>}
      </div>
    </article>
  );

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div className={s.head}>
        <div className="page-head" style={{ marginBottom: 0 }}>
          <h1>{t("sparks.title")}</h1>
          <div className="page-sub">{t("sparks.subtitle")}</div>
        </div>
        <div className={s.headActions}>
          <select className={s.sel} value={sort} aria-label={t("sparks.sort.top")} onChange={(e) => setSort(e.target.value as "top" | "new")}>
            <option value="top">{t("sparks.sort.top")}</option>
            <option value="new">{t("sparks.sort.new")}</option>
          </select>
          <div className={s.seg} role="group">
            <button type="button" className={`${s.segBtn}${view === "list" ? ` ${s.segOn}` : ""}`} aria-pressed={view === "list"} onClick={() => setView("list")}><List size={14} />{t("sparks.view.list")}</button>
            <button type="button" className={`${s.segBtn}${view === "board" ? ` ${s.segOn}` : ""}`} aria-pressed={view === "board"} onClick={() => setView("board")}><LayoutGrid size={14} />{t("sparks.view.board")}</button>
          </div>
          <button type="button" className="btn primary" onClick={() => setForm({ spark: null, key: Date.now() })}><Plus size={15} /> {t("sparks.new")}</button>
        </div>
      </div>

      {data.items.length === 0 ? (
        <div className="card">
          <Empty icon={<Sparkles size={22} />} title={t("sparks.empty_title")} hint={t("sparks.empty_hint")}
            action={<button type="button" className="btn primary" style={{ marginTop: 10 }} onClick={() => setForm({ spark: null, key: Date.now() })}><Plus size={15} /> {t("sparks.new")}</button>} />
        </div>
      ) : view === "list" ? (
        <>
          <div className={s.filters} role="toolbar">
            <button type="button" className={`${s.fchip}${filter === "all" ? ` ${s.fchipOn}` : ""}`} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>{t("sparks.filter.all")} <span className={s.fcount}>{data.items.length}</span></button>
            {data.statuses.map((st) => (
              <button key={st} type="button" className={`${s.fchip}${filter === st ? ` ${s.fchipOn}` : ""}`} aria-pressed={filter === st} onClick={() => setFilter(st)}>{t(`sparks.status.${st}`)} <span className={s.fcount}>{counts[st]}</span></button>
            ))}
          </div>
          {shown.length === 0 ? <div className="muted small">{t("sparks.empty_filter")}</div> : <div className={s.list}>{shown.map(card)}</div>}
        </>
      ) : (
        <div className={s.board}>
          {data.statuses.map((st) => (
            <div key={st} className={s.col}>
              <div className={s.colHead}><span>{t(`sparks.status.${st}`)}</span><span className={s.fcount}>{counts[st]}</span></div>
              {sorted.filter((i) => i.status === st).map(card)}
            </div>
          ))}
        </div>
      )}

      {form && <SparkForm key={form.key} open onClose={() => setForm(null)} spark={form.spark} scopes={data.scopes} onSaved={refresh} />}
    </div>
  );
}
