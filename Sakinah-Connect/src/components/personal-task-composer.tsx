"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlignLeft,
  BarChart3,
  Bell,
  Bug,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Circle,
  Cloud,
  DollarSign,
  FileText,
  Flag,
  Folder,
  Gauge,
  Globe,
  Hash,
  Languages,
  Link2,
  List,
  ListChecks,
  Mail,
  MapPin,
  MessageSquare,
  Minimize2,
  Paperclip,
  PenLine,
  Phone,
  Plus,
  RectangleHorizontal,
  Search,
  Shirt,
  Smile,
  Sparkles,
  SquareFunction,
  Star,
  Tag,
  Type,
  User,
  UserRound,
  Users,
  Video,
  Wand2,
  X,
} from "lucide-react";
import { invalidateAll, newKey, post, useApi } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useSession, useToast } from "@/components/providers";
import {
  BOARD_STAGES,
  PERSONAL_ITEM_TYPES,
  PRIORITIES,
  type PersonalItemType,
  type Priority,
  type Stage,
} from "@/lib/shared/constants";
import {
  PERSONAL_FIELD_TYPES,
  type PersonalFieldDef,
  type PersonalFieldKind,
} from "@/lib/client/personal-field-types";
import { Avatar } from "@/components/ui";
import { DueDatePicker } from "@/components/due-date-picker";

type PersonalProject = { id: string; name: string };
type ComposerKind = "task" | "reminder";

const TYPE_META: Record<PersonalItemType, { icon: ReactNode; labelKey: string }> = {
  task: { icon: <Circle size={15} />, labelKey: "ptc.type.task" },
  bug: { icon: <Bug size={15} />, labelKey: "ptc.type.bug" },
  meeting_note: {
    icon: (
      <span className="ptc-type-meeting-icon" aria-hidden>
        <FileText size={14} />
        <Video size={9} />
      </span>
    ),
    labelKey: "ptc.type.meeting_note",
  },
};

const FIELD_ICON: Record<string, ReactNode> = {
  sparkles: <Sparkles size={15} />,
  list: <List size={15} />,
  type: <Type size={15} />,
  calendar: <CalendarDays size={15} />,
  "align-left": <AlignLeft size={15} />,
  hash: <Hash size={15} />,
  tag: <Tag size={15} />,
  "check-square": <CheckSquare size={15} />,
  dollar: <DollarSign size={15} />,
  globe: <Globe size={15} />,
  function: <SquareFunction size={15} />,
  message: <MessageSquare size={15} />,
  paperclip: <Paperclip size={15} />,
  link: <Link2 size={15} />,
  users: <Users size={15} />,
  gauge: <Gauge size={15} />,
  mail: <Mail size={15} />,
  phone: <Phone size={15} />,
  folder: <Folder size={15} />,
  languages: <Languages size={15} />,
  smile: <Smile size={15} />,
  "check-circle": <CheckCircle2 size={15} />,
  "map-pin": <MapPin size={15} />,
  star: <Star size={15} />,
  "bar-chart": <BarChart3 size={15} />,
  pen: <PenLine size={15} />,
  rectangle: <RectangleHorizontal size={15} />,
  "list-checks": <ListChecks size={15} />,
  shirt: <Shirt size={15} />,
};

type ExtraField = { key: string; kind: PersonalFieldKind; value: string; confirmed: boolean };
type PendingAttach =
  | { id: string; kind: "file"; name: string; size: number }
  | { id: string; kind: "drive"; name: string; url: string }
  | { id: string; kind: "link"; name: string; url: string };
type AttachPanel = null | "menu" | "drive" | "link";

function fieldIcon(def: PersonalFieldDef) {
  return FIELD_ICON[def.icon] ?? <Sparkles size={15} />;
}

type Props = {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
  /** Prefill due date (YYYY-MM-DD), e.g. today for Today & Overdue. */
  defaultDue?: string | null;
  /** Prefill personal project. */
  defaultProjectId?: string | null;
  /** Start on Reminder tab. */
  defaultKind?: ComposerKind;
};

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function PersonalTaskComposer({
  open,
  onClose,
  onCreated,
  defaultDue = null,
  defaultProjectId = null,
  defaultKind = "task",
}: Props) {
  const { t } = useT();
  const { session } = useSession();
  const { toast, error } = useToast();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  const projects = useApi<{ items: PersonalProject[] }>(open ? "/personal-projects" : null);

  const [kind, setKind] = useState<ComposerKind>(defaultKind);
  const [itemType, setItemType] = useState<PersonalItemType>("task");
  const [typeOpen, setTypeOpen] = useState(false);
  const [typeQuery, setTypeQuery] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("");
  const [stage, setStage] = useState<Stage>("todo");
  const [due, setDue] = useState("");
  const [start, setStart] = useState("");
  const [priority, setPriority] = useState<Priority>(3);
  const [busy, setBusy] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [fieldQuery, setFieldQuery] = useState("");
  const [extraFields, setExtraFields] = useState<ExtraField[]>([]);
  const [attachPanel, setAttachPanel] = useState<AttachPanel>(null);
  const [pendingAttaches, setPendingAttaches] = useState<PendingAttach[]>([]);
  const [driveName, setDriveName] = useState("");
  const [driveUrl, setDriveUrl] = useState("");
  const [linkName, setLinkName] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const typeMenuRef = useRef<HTMLDivElement>(null);
  const fieldsMenuRef = useRef<HTMLDivElement>(null);
  const fieldsBtnRef = useRef<HTMLButtonElement>(null);
  const fieldsPopRef = useRef<HTMLDivElement>(null);
  const [fieldsPos, setFieldsPos] = useState<{ top: number; left: number } | null>(null);
  const attachRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setKind(defaultKind);
    setItemType("task");
    setTypeOpen(false);
    setTypeQuery("");
    setTitle("");
    setDescription("");
    setProjectId(defaultProjectId ?? "");
    setStage("todo");
    setDue(defaultDue ?? (defaultKind === "reminder" ? todayIso() : ""));
    setStart("");
    setPriority(3);
    setBusy(false);
    setFieldsOpen(false);
    setFieldQuery("");
    setExtraFields([]);
    setAttachPanel(null);
    setPendingAttaches([]);
    setDriveName("");
    setDriveUrl("");
    setLinkName("");
    setLinkUrl("");
    const tmr = window.setTimeout(() => titleRef.current?.focus(), 40);
    return () => window.clearTimeout(tmr);
  }, [open, defaultDue, defaultProjectId, defaultKind]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (attachPanel) {
          setAttachPanel(null);
          return;
        }
        if (fieldsOpen) {
          setFieldsOpen(false);
          return;
        }
        if (typeOpen) {
          setTypeOpen(false);
          return;
        }
        if (!busy) onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onClose, typeOpen, fieldsOpen, attachPanel]);

  useEffect(() => {
    if (!typeOpen) return;
    const away = (e: MouseEvent) => {
      if (!typeMenuRef.current?.contains(e.target as Node)) setTypeOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [typeOpen]);

  useLayoutEffect(() => {
    if (!fieldsOpen || !fieldsBtnRef.current) {
      setFieldsPos(null);
      return;
    }
    const place = () => {
      const r = fieldsBtnRef.current!.getBoundingClientRect();
      const popW = Math.min(300, window.innerWidth - 16);
      const popH = fieldsPopRef.current?.offsetHeight ?? 400;
      let left = r.left;
      if (left + popW > window.innerWidth - 8) left = Math.max(8, window.innerWidth - popW - 8);
      const openUp = r.top > popH + 16;
      const top = openUp ? Math.max(8, r.top - popH - 8) : Math.min(window.innerHeight - popH - 8, r.bottom + 8);
      setFieldsPos({ top, left });
    };
    place();
    requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [fieldsOpen, fieldQuery]);

  useEffect(() => {
    if (!fieldsOpen) return;
    const away = (e: MouseEvent) => {
      const node = e.target as Node;
      if (fieldsMenuRef.current?.contains(node) || fieldsPopRef.current?.contains(node)) return;
      setFieldsOpen(false);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [fieldsOpen]);

  useEffect(() => {
    if (!attachPanel) return;
    const away = (e: MouseEvent) => {
      if (!attachRef.current?.contains(e.target as Node)) setAttachPanel(null);
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [attachPanel]);

  const filteredTypes = useMemo(() => {
    const q = typeQuery.trim().toLowerCase();
    if (!q) return [...PERSONAL_ITEM_TYPES];
    return PERSONAL_ITEM_TYPES.filter((id) => {
      const label = t(TYPE_META[id].labelKey).toLowerCase();
      return label.includes(q) || id.replace("_", " ").includes(q);
    });
  }, [typeQuery, t]);

  const filteredFieldDefs = useMemo(() => {
    const q = fieldQuery.trim().toLowerCase();
    if (!q) return PERSONAL_FIELD_TYPES;
    return PERSONAL_FIELD_TYPES.filter((def) => {
      const label = t(def.labelKey).toLowerCase();
      return label.includes(q) || def.id.replace(/_/g, " ").includes(q);
    });
  }, [fieldQuery, t]);

  const aiFieldDefs = useMemo(() => filteredFieldDefs.filter((d) => d.section === "ai"), [filteredFieldDefs]);
  const allFieldDefs = useMemo(() => filteredFieldDefs.filter((d) => d.section === "all"), [filteredFieldDefs]);

  const addField = (kind: PersonalFieldKind) => {
    const key = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setExtraFields((prev) => [...prev, { key, kind, value: "", confirmed: false }]);
    setFieldsOpen(false);
    setFieldQuery("");
    window.setTimeout(() => {
      const el = document.querySelector<HTMLInputElement>(`[data-ptc-field="${key}"]`);
      el?.focus();
    }, 40);
  };

  const confirmField = (key: string) => {
    setExtraFields((prev) =>
      prev.map((f) => {
        if (f.key !== key) return f;
        const trimmed = f.value.trim();
        if (!trimmed && f.kind !== "checkbox") return f;
        return { ...f, value: trimmed || f.value, confirmed: true };
      }),
    );
  };

  if (!open) return null;

  const me = session?.me;
  const stageLabel = (s: Stage) => {
    if (s === "todo") return t("sprint_board.stage.todo");
    if (s === "in_progress") return t("sprint_board.stage.in_progress");
    if (s === "successfully_done") return t("sprint_board.stage.completed");
    return t(`stage.${s}`);
  };
  const activeType = TYPE_META[itemType];

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || busy) return;
    if (kind === "reminder" && !due) {
      toast(t("ptc.reminder_needs_due"), "error");
      return;
    }
    setBusy(true);
    try {
      await post(
        "/personal-tasks",
        {
          title: trimmed,
          description: description.trim() || undefined,
          personal_project_id: projectId || null,
          stage,
          priority,
          due_date: due || null,
          item_type: itemType,
          estimate_minutes: null,
        },
        newKey(),
      );
      invalidateAll();
      toast(
        kind === "reminder" ? t("ptc.reminder_created") : t("my_space.tasks.personal_created"),
        "success",
      );
      onCreated?.();
      onClose();
    } catch (err) {
      error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="modal wide ptc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="ptc-head">
          <div className="ptc-tabs" role="tablist" aria-label={t("ptc.kind")}>
            <button
              type="button"
              role="tab"
              aria-selected={kind === "task"}
              className={`ptc-tab${kind === "task" ? " active" : ""}`}
              onClick={() => setKind("task")}
            >
              {t("ptc.tab_task")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={kind === "reminder"}
              className={`ptc-tab${kind === "reminder" ? " active" : ""}`}
              onClick={() => {
                setKind("reminder");
                if (!due) setDue(todayIso());
              }}
            >
              {t("ptc.tab_reminder")}
            </button>
          </div>
          <div className="ptc-head-actions">
            <button type="button" className="icon-btn" aria-label={t("ptc.minimize")} disabled>
              <Minimize2 size={15} />
            </button>
            <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label={t("common.close")}>
              <X size={16} />
            </button>
          </div>
        </header>

        <form className="ptc-body" onSubmit={(e) => void submit(e)} autoComplete="off">
          <div className="ptc-selectors">
            <label className="ptc-pill">
              <UserRound size={14} aria-hidden />
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                aria-label={t("my_space.tasks.personal_project")}
                autoComplete="off"
              >
                <option value="">{t("ptc.personal_list")}</option>
                {(projects.data?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={13} aria-hidden />
            </label>

            <div className="ptc-type" ref={typeMenuRef}>
              <button
                type="button"
                className={`ptc-pill ptc-type-trigger${typeOpen ? " open" : ""}`}
                aria-haspopup="listbox"
                aria-expanded={typeOpen}
                aria-label={t("ptc.task_types")}
                onClick={() => setTypeOpen((v) => !v)}
              >
                <span className="ptc-type-trigger-icon">{activeType.icon}</span>
                <span>{t(activeType.labelKey)}</span>
                <ChevronDown size={13} aria-hidden />
              </button>
              {typeOpen ? (
                <div className="ptc-type-menu" role="listbox" aria-label={t("ptc.task_types")}>
                  <label className="ptc-type-search">
                    <Search size={14} aria-hidden />
                    <input
                      value={typeQuery}
                      onChange={(e) => setTypeQuery(e.target.value)}
                      placeholder={t("ptc.type_search")}
                      autoFocus
                    />
                  </label>
                  <div className="ptc-type-section">
                    <div className="ptc-type-section-head">
                      <span>{t("ptc.task_types")}</span>
                    </div>
                    <ul className="ptc-type-list">
                      {filteredTypes.map((id) => {
                        const meta = TYPE_META[id];
                        const selected = id === itemType;
                        return (
                          <li key={id}>
                            <button
                              type="button"
                              role="option"
                              aria-selected={selected}
                              className={`ptc-type-option${selected ? " selected" : ""}`}
                              onClick={() => {
                                setItemType(id);
                                setTypeOpen(false);
                                setTypeQuery("");
                              }}
                            >
                              <span className="ptc-type-option-icon">{meta.icon}</span>
                              <span className="grow">{t(meta.labelKey)}</span>
                              {selected ? <Check size={14} aria-hidden /> : null}
                            </button>
                          </li>
                        );
                      })}
                      {!filteredTypes.length ? (
                        <li className="ptc-type-empty muted tiny">{t("ptc.type_no_match")}</li>
                      ) : null}
                    </ul>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <input
            ref={titleRef}
            id={titleId}
            className="ptc-title"
            name="personal_task_title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("ptc.title_placeholder")}
            maxLength={160}
            required
            autoComplete="off"
            autoCorrect="off"
            spellCheck
            data-1p-ignore
            data-lpignore="true"
            data-form-type="other"
          />

          <textarea
            className="ptc-desc"
            name="personal_task_description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("ptc.desc_placeholder")}
            rows={5}
            autoComplete="off"
            data-1p-ignore
            data-lpignore="true"
            data-form-type="other"
          />

          <div className="ptc-attrs">
            <label className="ptc-attr ptc-status">
              <span className={`ptc-status-dot stage-${stage}`} aria-hidden />
              <select value={stage} onChange={(e) => setStage(e.target.value as Stage)} aria-label={t("stage.change")}>
                {BOARD_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {stageLabel(s)}
                  </option>
                ))}
              </select>
            </label>

            <span className="ptc-attr is-static" title={t("ptc.assignee_you")}>
              {me ? <Avatar name={me.display_name} size={18} /> : <User size={14} />}
              <span>{me?.display_name ?? t("ptc.assignee")}</span>
            </span>

            <DueDatePicker due={due} start={start} onDueChange={setDue} onStartChange={setStart} />

            <label className="ptc-attr">
              <Flag size={14} aria-hidden />
              <select
                value={priority}
                onChange={(e) => setPriority(Number(e.target.value) as Priority)}
                aria-label={t("ptc.priority")}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {t(`urgency.${p}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ptc-fields" ref={fieldsMenuRef}>
            <div className="ptc-fields-label">{t("ptc.fields")}</div>

            {extraFields.length ? (
              <ul className="ptc-field-rows">
                {extraFields.map((field) => {
                  const def = PERSONAL_FIELD_TYPES.find((d) => d.id === field.kind);
                  if (!def) return null;
                  const canConfirm = field.kind === "checkbox" || field.value.trim().length > 0;
                  return (
                    <li
                      key={field.key}
                      className={`ptc-field-row${field.confirmed ? " is-confirmed" : " is-editing"}`}
                    >
                      <span className={`ptc-field-ico tone-${def.tone}`} aria-hidden>
                        {fieldIcon(def)}
                      </span>
                      <span className="ptc-field-name">{t(def.labelKey)}</span>
                      {field.kind === "checkbox" ? (
                        <label className="ptc-field-check">
                          <input
                            type="checkbox"
                            checked={field.value === "1"}
                            onChange={(e) =>
                              setExtraFields((prev) =>
                                prev.map((f) =>
                                  f.key === field.key
                                    ? { ...f, value: e.target.checked ? "1" : "", confirmed: true }
                                    : f,
                                ),
                              )
                            }
                          />
                        </label>
                      ) : field.confirmed ? (
                        <button
                          type="button"
                          className="ptc-field-value"
                          onClick={() =>
                            setExtraFields((prev) =>
                              prev.map((f) => (f.key === field.key ? { ...f, confirmed: false } : f)),
                            )
                          }
                          title={t("ptc.field_edit")}
                        >
                          {field.value}
                        </button>
                      ) : (
                        <div className="ptc-field-edit">
                          <input
                            data-ptc-field={field.key}
                            className="ptc-field-input"
                            value={field.value}
                            onChange={(e) =>
                              setExtraFields((prev) =>
                                prev.map((f) =>
                                  f.key === field.key ? { ...f, value: e.target.value, confirmed: false } : f,
                                ),
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                if (canConfirm) confirmField(field.key);
                              }
                              if (e.key === "Escape") {
                                e.preventDefault();
                                e.stopPropagation();
                                if (!field.value.trim()) {
                                  setExtraFields((prev) => prev.filter((f) => f.key !== field.key));
                                } else {
                                  confirmField(field.key);
                                }
                              }
                            }}
                            placeholder={t("ptc.field_value_placeholder")}
                            type={
                              field.kind === "number" || field.kind === "money" || field.kind === "rating"
                                ? "number"
                                : field.kind === "date"
                                  ? "date"
                                  : field.kind === "email"
                                    ? "email"
                                    : field.kind === "website"
                                      ? "url"
                                      : "text"
                            }
                          />
                          <kbd className="ptc-field-enter-hint" title={t("ptc.field_press_enter")}>
                            ↵
                          </kbd>
                        </div>
                      )}
                      <div className="ptc-field-actions">
                        {!field.confirmed && field.kind !== "checkbox" ? (
                          <button
                            type="button"
                            className="ptc-field-confirm"
                            disabled={!canConfirm}
                            aria-label={t("ptc.field_save")}
                            title={`${t("ptc.field_save")} (Enter)`}
                            onClick={() => confirmField(field.key)}
                          >
                            <Check size={14} />
                          </button>
                        ) : field.confirmed ? (
                          <span className="ptc-field-saved" title={t("ptc.field_saved")} aria-hidden>
                            <Check size={13} />
                          </span>
                        ) : null}
                        <button
                          type="button"
                          className="ptc-field-remove"
                          aria-label={t("common.delete")}
                          onClick={() => setExtraFields((prev) => prev.filter((f) => f.key !== field.key))}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            <button
              ref={fieldsBtnRef}
              type="button"
              className={`ptc-fields-add${fieldsOpen ? " open" : ""}`}
              aria-haspopup="dialog"
              aria-expanded={fieldsOpen}
              onClick={() => setFieldsOpen((v) => !v)}
            >
              <Plus size={14} /> {t("ptc.create_field")}
            </button>

            {fieldsOpen && typeof document !== "undefined"
              ? createPortal(
                  <div
                    ref={fieldsPopRef}
                    className="ptc-fields-menu is-fixed"
                    role="dialog"
                    aria-label={t("ptc.fields")}
                    style={
                      fieldsPos
                        ? { top: fieldsPos.top, left: fieldsPos.left, visibility: "visible" }
                        : { top: -9999, left: 0, visibility: "hidden" }
                    }
                  >
                    <label className="ptc-type-search">
                      <Search size={14} aria-hidden />
                      <input
                        value={fieldQuery}
                        onChange={(e) => setFieldQuery(e.target.value)}
                        placeholder={t("ptc.field_search")}
                        autoFocus
                      />
                    </label>

                    {aiFieldDefs.length ? (
                      <div className="ptc-type-section">
                        <div className="ptc-type-section-head">
                          <span>{t("ptc.fields_ai")}</span>
                          <ChevronDown size={13} aria-hidden />
                        </div>
                        <ul className="ptc-type-list">
                          {aiFieldDefs.map((def) => (
                            <li key={def.id}>
                              <button type="button" className="ptc-type-option" onClick={() => addField(def.id)}>
                                <span className={`ptc-field-ico tone-${def.tone}`}>{fieldIcon(def)}</span>
                                <span className="grow">{t(def.labelKey)}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {allFieldDefs.length ? (
                      <div className="ptc-type-section">
                        <div className="ptc-type-section-head">
                          <span>{t("ptc.fields_all")}</span>
                          <ChevronDown size={13} aria-hidden />
                        </div>
                        <ul className="ptc-type-list ptc-fields-scroll">
                          {allFieldDefs.map((def) => (
                            <li key={def.id}>
                              <button type="button" className="ptc-type-option" onClick={() => addField(def.id)}>
                                <span className={`ptc-field-ico tone-${def.tone}`}>{fieldIcon(def)}</span>
                                <span className="grow">{t(def.labelKey)}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {!filteredFieldDefs.length ? (
                      <div className="ptc-type-empty muted tiny">{t("ptc.field_no_match")}</div>
                    ) : null}

                    <button
                      type="button"
                      className="ptc-fields-menu-create"
                      onClick={() => {
                        setFieldQuery("");
                        toast(t("ptc.fields_soon"), "info");
                      }}
                    >
                      <Plus size={14} /> {t("ptc.create_field")}
                    </button>
                  </div>,
                  document.body,
                )
              : null}
          </div>

          {pendingAttaches.length ? (
            <ul className="ptc-attach-list">
              {pendingAttaches.map((a) => (
                <li key={a.id} className="ptc-attach-chip">
                  <span className="ptc-attach-chip-ico" aria-hidden>
                    {a.kind === "file" ? <Paperclip size={13} /> : a.kind === "drive" ? <Cloud size={13} /> : <Link2 size={13} />}
                  </span>
                  <span className="ptc-attach-chip-name" title={a.kind === "file" ? a.name : a.url}>
                    {a.name}
                  </span>
                  <button
                    type="button"
                    className="ptc-field-remove"
                    aria-label={t("common.delete")}
                    onClick={() => setPendingAttaches((prev) => prev.filter((x) => x.id !== a.id))}
                  >
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <footer className="ptc-foot">
            <button type="button" className="ptc-templates" disabled title={t("ptc.templates_soon")}>
              <Wand2 size={14} /> {t("ptc.templates")}
            </button>
            <div className="ptc-foot-end">
              <div className="ptc-attach" ref={attachRef}>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="ptc-file-input"
                  multiple
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length) {
                      setPendingAttaches((prev) => [
                        ...prev,
                        ...files.map((f) => ({
                          id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                          kind: "file" as const,
                          name: f.name,
                          size: f.size,
                        })),
                      ]);
                    }
                    e.target.value = "";
                    setAttachPanel(null);
                  }}
                />
                <button
                  type="button"
                  className={`icon-btn${attachPanel ? " active" : ""}`}
                  aria-label={t("ptc.attach")}
                  aria-haspopup="menu"
                  aria-expanded={attachPanel === "menu"}
                  onClick={() => setAttachPanel((v) => (v ? null : "menu"))}
                >
                  <Paperclip size={15} />
                </button>

                {attachPanel === "menu" ? (
                  <div className="ptc-attach-menu" role="menu" aria-label={t("ptc.attach")}>
                    <button
                      type="button"
                      role="menuitem"
                      className="ptc-attach-option"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Paperclip size={15} aria-hidden />
                      <span>{t("ptc.attach_upload")}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="ptc-attach-option"
                      onClick={() => {
                        setDriveName("");
                        setDriveUrl("");
                        setAttachPanel("drive");
                      }}
                    >
                      <span className="ptc-attach-gdrive" aria-hidden>
                        <Cloud size={15} />
                      </span>
                      <span>{t("ptc.attach_gdrive")}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="ptc-attach-option"
                      onClick={() => {
                        setLinkName("");
                        setLinkUrl("");
                        setAttachPanel("link");
                      }}
                    >
                      <Link2 size={15} aria-hidden />
                      <span>{t("ptc.attach_link")}</span>
                    </button>
                  </div>
                ) : null}

                {attachPanel === "drive" ? (
                  <div className="ptc-attach-panel" role="dialog" aria-label={t("ptc.attach_gdrive")}>
                    <div className="ptc-attach-panel-title">{t("ptc.attach_gdrive")}</div>
                    <input
                      value={driveName}
                      onChange={(e) => setDriveName(e.target.value)}
                      placeholder={t("task.drive_name")}
                      maxLength={160}
                      autoFocus
                    />
                    <input
                      value={driveUrl}
                      onChange={(e) => setDriveUrl(e.target.value)}
                      placeholder={t("task.drive_url")}
                    />
                    <div className="ptc-attach-panel-actions">
                      <button type="button" className="btn" onClick={() => setAttachPanel(null)}>
                        {t("common.cancel")}
                      </button>
                      <button
                        type="button"
                        className="btn primary"
                        disabled={!driveName.trim() || !driveUrl.trim()}
                        onClick={() => {
                          setPendingAttaches((prev) => [
                            ...prev,
                            {
                              id: `drive-${Date.now()}`,
                              kind: "drive",
                              name: driveName.trim(),
                              url: driveUrl.trim(),
                            },
                          ]);
                          setAttachPanel(null);
                        }}
                      >
                        {t("common.add")}
                      </button>
                    </div>
                  </div>
                ) : null}

                {attachPanel === "link" ? (
                  <div className="ptc-attach-panel" role="dialog" aria-label={t("ptc.attach_link")}>
                    <div className="ptc-attach-panel-title">{t("ptc.attach_link")}</div>
                    <input
                      value={linkName}
                      onChange={(e) => setLinkName(e.target.value)}
                      placeholder={t("ptc.attach_link_name")}
                      maxLength={160}
                      autoFocus
                    />
                    <input
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder={t("ptc.attach_link_url")}
                    />
                    <div className="ptc-attach-panel-actions">
                      <button type="button" className="btn" onClick={() => setAttachPanel(null)}>
                        {t("common.cancel")}
                      </button>
                      <button
                        type="button"
                        className="btn primary"
                        disabled={!linkUrl.trim()}
                        onClick={() => {
                          const url = linkUrl.trim();
                          setPendingAttaches((prev) => [
                            ...prev,
                            {
                              id: `link-${Date.now()}`,
                              kind: "link",
                              name: linkName.trim() || url,
                              url,
                            },
                          ]);
                          setAttachPanel(null);
                        }}
                      >
                        {t("common.add")}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
              <button type="button" className="icon-btn ptc-watch" disabled aria-label={t("ptc.watch")} title={t("ptc.watch_you")}>
                <Bell size={15} />
                <span className="ptc-watch-badge">1</span>
              </button>
              <button type="submit" className="btn primary ptc-create" disabled={busy || !title.trim()}>
                <Sparkles size={14} aria-hidden />
                {kind === "reminder" ? t("ptc.create_reminder") : t("ptc.create_task")}
                <span className="ptc-create-split" aria-hidden>
                  <ChevronDown size={14} />
                </span>
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
