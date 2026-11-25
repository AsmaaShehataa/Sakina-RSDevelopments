export type PersonalFieldKind =
  | "summary"
  | "ai_custom_text"
  | "ai_custom_dropdown"
  | "dropdown"
  | "text"
  | "date"
  | "text_area"
  | "number"
  | "labels"
  | "checkbox"
  | "money"
  | "website"
  | "formula"
  | "progress_updates"
  | "files"
  | "relationship"
  | "people"
  | "progress_auto"
  | "email"
  | "phone"
  | "categorize"
  | "custom_dropdown"
  | "translation"
  | "sentiment"
  | "tasks"
  | "location"
  | "progress_manual"
  | "rating"
  | "voting"
  | "signature"
  | "button"
  | "action_items"
  | "tshirt_size";

export type PersonalFieldTone = "ai" | "teal" | "pink" | "purple" | "orange" | "blue" | "brown";

export type PersonalFieldDef = {
  id: PersonalFieldKind;
  labelKey: string;
  section: "ai" | "all";
  tone: PersonalFieldTone;
  icon: string;
};

/** ClickUp-style custom field catalog for the personal task composer. */
export const PERSONAL_FIELD_TYPES: PersonalFieldDef[] = [
  { id: "summary", labelKey: "ptc.field.summary", section: "ai", tone: "ai", icon: "sparkles" },
  { id: "ai_custom_text", labelKey: "ptc.field.ai_custom_text", section: "ai", tone: "ai", icon: "sparkles" },
  { id: "ai_custom_dropdown", labelKey: "ptc.field.ai_custom_dropdown", section: "ai", tone: "ai", icon: "sparkles" },

  { id: "dropdown", labelKey: "ptc.field.dropdown", section: "all", tone: "teal", icon: "list" },
  { id: "text", labelKey: "ptc.field.text", section: "all", tone: "teal", icon: "type" },
  { id: "date", labelKey: "ptc.field.date", section: "all", tone: "teal", icon: "calendar" },
  { id: "text_area", labelKey: "ptc.field.text_area", section: "all", tone: "teal", icon: "align-left" },
  { id: "number", labelKey: "ptc.field.number", section: "all", tone: "teal", icon: "hash" },
  { id: "labels", labelKey: "ptc.field.labels", section: "all", tone: "teal", icon: "tag" },
  { id: "checkbox", labelKey: "ptc.field.checkbox", section: "all", tone: "teal", icon: "check-square" },
  { id: "money", labelKey: "ptc.field.money", section: "all", tone: "teal", icon: "dollar" },
  { id: "website", labelKey: "ptc.field.website", section: "all", tone: "teal", icon: "globe" },
  { id: "formula", labelKey: "ptc.field.formula", section: "all", tone: "teal", icon: "function" },
  { id: "progress_updates", labelKey: "ptc.field.progress_updates", section: "all", tone: "purple", icon: "message" },
  { id: "files", labelKey: "ptc.field.files", section: "all", tone: "pink", icon: "paperclip" },
  { id: "relationship", labelKey: "ptc.field.relationship", section: "all", tone: "orange", icon: "link" },
  { id: "people", labelKey: "ptc.field.people", section: "all", tone: "blue", icon: "users" },
  { id: "progress_auto", labelKey: "ptc.field.progress_auto", section: "all", tone: "orange", icon: "gauge" },
  { id: "email", labelKey: "ptc.field.email", section: "all", tone: "pink", icon: "mail" },
  { id: "phone", labelKey: "ptc.field.phone", section: "all", tone: "purple", icon: "phone" },
  { id: "categorize", labelKey: "ptc.field.categorize", section: "all", tone: "purple", icon: "folder" },
  { id: "custom_dropdown", labelKey: "ptc.field.custom_dropdown", section: "all", tone: "pink", icon: "list" },
  { id: "translation", labelKey: "ptc.field.translation", section: "all", tone: "purple", icon: "languages" },
  { id: "sentiment", labelKey: "ptc.field.sentiment", section: "all", tone: "pink", icon: "smile" },
  { id: "tasks", labelKey: "ptc.field.tasks", section: "all", tone: "brown", icon: "check-circle" },
  { id: "location", labelKey: "ptc.field.location", section: "all", tone: "pink", icon: "map-pin" },
  { id: "progress_manual", labelKey: "ptc.field.progress_manual", section: "all", tone: "orange", icon: "gauge" },
  { id: "rating", labelKey: "ptc.field.rating", section: "all", tone: "purple", icon: "star" },
  { id: "voting", labelKey: "ptc.field.voting", section: "all", tone: "blue", icon: "bar-chart" },
  { id: "signature", labelKey: "ptc.field.signature", section: "all", tone: "pink", icon: "pen" },
  { id: "button", labelKey: "ptc.field.button", section: "all", tone: "blue", icon: "rectangle" },
  { id: "action_items", labelKey: "ptc.field.action_items", section: "all", tone: "purple", icon: "list-checks" },
  { id: "tshirt_size", labelKey: "ptc.field.tshirt_size", section: "all", tone: "purple", icon: "shirt" },
];
