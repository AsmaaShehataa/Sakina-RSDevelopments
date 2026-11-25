/** Starter Excalidraw scenes for workspace whiteboard templates. */

export const WHITEBOARD_TEMPLATE_KEYS = ["org_chart", "action_plan", "journey_map"] as const;
export type WhiteboardTemplateKey = (typeof WHITEBOARD_TEMPLATE_KEYS)[number];

export type WhiteboardScene = {
  type: "excalidraw";
  version: 2;
  source: "sakinah-connect";
  elements: any[];
  appState: Record<string, unknown>;
  files: Record<string, unknown>;
};

export const EMPTY_WHITEBOARD_SCENE: WhiteboardScene = {
  type: "excalidraw",
  version: 2,
  source: "sakinah-connect",
  elements: [],
  appState: { viewBackgroundColor: "#f8f9fa", gridSize: 20 },
  files: {},
};

export const WHITEBOARD_TEMPLATE_META: Record<
  WhiteboardTemplateKey,
  { name: string; descriptionKey: string; tone: "pink" | "green" | "blue" }
> = {
  org_chart: {
    name: "Organizational Chart",
    descriptionKey: "whiteboards.template.org_chart_desc",
    tone: "pink",
  },
  action_plan: {
    name: "Action Plan",
    descriptionKey: "whiteboards.template.action_plan_desc",
    tone: "green",
  },
  journey_map: {
    name: "Customer Journey Map",
    descriptionKey: "whiteboards.template.journey_map_desc",
    tone: "blue",
  },
};

let seq = 0;
function eid(prefix: string) {
  seq += 1;
  return `${prefix}${seq}`;
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) || 1;
}

/** Fractional index for Excalidraw 0.17+ ordering. */
function indexAt(n: number) {
  // a0, a1, … a9, b0 …
  const letter = String.fromCharCode(97 + Math.floor(n / 10));
  return `${letter}${n % 10}`;
}

function base(partial: Record<string, unknown>) {
  const id = String(partial.id);
  const n = seq;
  return {
    angle: 0,
    strokeColor: "#1e1e1e",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [] as string[],
    frameId: null,
    roundness: null as { type: number } | null,
    seed: hash(id),
    versionNonce: hash(id + "v"),
    version: 1,
    isDeleted: false,
    boundElements: null as any,
    updated: Date.now(),
    link: null,
    locked: false,
    index: indexAt(n),
    ...partial,
    id,
  };
}

function rect(x: number, y: number, w: number, h: number, bg: string, stroke = "#868e96", round = true) {
  return base({
    id: eid("r"),
    type: "rectangle",
    x,
    y,
    width: w,
    height: h,
    backgroundColor: bg,
    strokeColor: stroke,
    roundness: round ? { type: 3 } : null,
  });
}

function textEl(x: number, y: number, label: string, opts: { fontSize?: number; color?: string; align?: string; width?: number } = {}) {
  const fontSize = opts.fontSize ?? 16;
  const width = opts.width ?? Math.max(60, Math.ceil(label.length * fontSize * 0.58));
  const height = Math.ceil(fontSize * 1.35 * (label.split("\n").length));
  return base({
    id: eid("t"),
    type: "text",
    x,
    y,
    width,
    height,
    strokeColor: opts.color ?? "#1e1e1e",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    roundness: null,
    text: label,
    fontSize,
    fontFamily: 3, // Cascadia / clean sans-like
    textAlign: opts.align ?? "center",
    verticalAlign: "middle",
    containerId: null,
    originalText: label,
    autoResize: true,
    lineHeight: 1.25,
  });
}

function arrow(x: number, y: number, points: [number, number][], color = "#495057") {
  const last = points[points.length - 1];
  return base({
    id: eid("a"),
    type: "arrow",
    x,
    y,
    width: Math.abs(last[0]),
    height: Math.abs(last[1]),
    strokeColor: color,
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 0,
    roundness: { type: 2 },
    startBinding: null,
    endBinding: null,
    lastCommittedPoint: null,
    startArrowhead: null,
    endArrowhead: "arrow",
    points,
  });
}

function line(x: number, y: number, points: [number, number][], color = "#495057") {
  const last = points[points.length - 1];
  return base({
    id: eid("l"),
    type: "line",
    x,
    y,
    width: Math.abs(last[0]),
    height: Math.abs(last[1]),
    strokeColor: color,
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 0,
    roundness: null,
    startBinding: null,
    endBinding: null,
    lastCommittedPoint: null,
    startArrowhead: null,
    endArrowhead: null,
    points,
  });
}

/** ClickUp-style org node: yellow task strip + blue role title. */
function orgNode(x: number, y: number, role: string, w = 200) {
  const headerH = 52;
  const footerH = 36;
  const h = headerH + footerH;
  const g = eid("g");
  const yellow = rect(x, y, w, headerH, "#ffe066", "#fab005", true);
  yellow.groupIds = [g];
  const blue = rect(x, y + headerH - 2, w, footerH, "#4dabf7", "#228be6", true);
  blue.groupIds = [g];
  const hint = textEl(x + 10, y + 10, "Add a person / task here", {
    fontSize: 12,
    color: "#5c5f66",
    align: "left",
    width: w - 20,
  });
  hint.groupIds = [g];
  const roleText = textEl(x + 10, y + headerH + 6, role, {
    fontSize: 15,
    color: "#ffffff",
    align: "left",
    width: w - 20,
  });
  roleText.groupIds = [g];
  return { elements: [yellow, blue, hint, roleText], w, h, cx: x + w / 2, bottom: y + h };
}

function scene(elements: any[]): WhiteboardScene {
  return {
    type: "excalidraw",
    version: 2,
    source: "sakinah-connect",
    elements,
    appState: {
      viewBackgroundColor: "#f1f3f5",
      gridSize: 20,
      currentItemRoughness: 0,
      currentItemFontFamily: 3,
    },
    files: {},
  };
}

function orgChartScene(): WhiteboardScene {
  seq = 0;
  const elements: any[] = [];

  // Legend / logo box
  elements.push(rect(40, 40, 260, 120, "#ffffff", "#adb5bd", true));
  elements.push(textEl(55, 55, "Insert company logo\n(optional)", { fontSize: 14, color: "#868e96", align: "left", width: 230 }));
  elements.push(rect(55, 110, 120, 32, "#4dabf7", "#228be6", true));
  elements.push(textEl(70, 116, "Position", { fontSize: 14, color: "#fff", align: "left", width: 90 }));

  // Pink sticky note
  elements.push(rect(340, 40, 220, 110, "#ffc9c9", "#fa5252", true));
  elements.push(
    textEl(355, 55, "Tip: duplicate a role card,\nedit the title, and drag\narrows to rebuild your org.", {
      fontSize: 13,
      color: "#5c5f66",
      align: "left",
      width: 190,
    }),
  );

  // Hierarchy positions (ClickUp-like tree)
  const president = orgNode(520, 200, "President", 220);
  elements.push(...president.elements);

  const vp1 = orgNode(120, 360, "Vice President", 200);
  const vp2 = orgNode(420, 360, "Vice President", 200);
  const ea = orgNode(720, 360, "Executive Assistant", 200);
  elements.push(...vp1.elements, ...vp2.elements, ...ea.elements);

  const mkt = orgNode(40, 540, "Marketing Supervisor", 190);
  const it = orgNode(280, 540, "IT Supervisor", 190);
  const ops = orgNode(520, 540, "Operations Manager", 190);
  elements.push(...mkt.elements, ...it.elements, ...ops.elements);

  const mktStaff = orgNode(40, 720, "Marketing Staff", 190);
  const itStaff = orgNode(280, 720, "IT Staff", 190);
  const opsAsst = orgNode(520, 720, "Operations Assistant", 190);
  elements.push(...mktStaff.elements, ...itStaff.elements, ...opsAsst.elements);

  // Connectors: President → VPs / EA
  const pMid = president.cx;
  const pBottom = president.bottom;
  elements.push(line(pMid, pBottom, [[0, 40]]));
  elements.push(line(vp1.cx, pBottom + 40, [[vp2.cx - vp1.cx + (ea.cx - vp2.cx), 0]]));
  elements.push(arrow(vp1.cx, pBottom + 40, [[0, 360 - (pBottom + 40)]]));
  elements.push(arrow(vp2.cx, pBottom + 40, [[0, 360 - (pBottom + 40)]]));
  elements.push(arrow(ea.cx, pBottom + 40, [[0, 360 - (pBottom + 40)]]));

  // VP1 → Marketing + IT
  elements.push(line(vp1.cx, vp1.bottom, [[0, 30]]));
  elements.push(line(mkt.cx, vp1.bottom + 30, [[it.cx - mkt.cx, 0]]));
  elements.push(arrow(mkt.cx, vp1.bottom + 30, [[0, 540 - (vp1.bottom + 30)]]));
  elements.push(arrow(it.cx, vp1.bottom + 30, [[0, 540 - (vp1.bottom + 30)]]));

  // VP2 → Operations
  elements.push(arrow(vp2.cx, vp2.bottom, [[ops.cx - vp2.cx, 540 - vp2.bottom]]));

  // Supervisors → staff
  elements.push(arrow(mkt.cx, mkt.bottom, [[0, 720 - mkt.bottom]]));
  elements.push(arrow(it.cx, it.bottom, [[0, 720 - it.bottom]]));
  elements.push(arrow(ops.cx, ops.bottom, [[0, 720 - ops.bottom]]));

  return scene(elements);
}

function actionPlanScene(): WhiteboardScene {
  seq = 0;
  const elements: any[] = [];
  elements.push(textEl(40, 30, "Action Plan", { fontSize: 28, align: "left", width: 240 }));

  const cols = [
    { title: "Goal", color: "#b2f2bb", items: ["Define the outcome", "Success metrics"] },
    { title: "Steps", color: "#ffec99", items: ["1. Research", "2. Draft plan", "3. Review", "4. Ship"] },
    { title: "Owners", color: "#ffc9c9", items: ["Assign owners", "Due dates", "Dependencies"] },
    { title: "Status", color: "#a5d8ff", items: ["Not started", "In progress", "Done"] },
  ];
  cols.forEach((col, i) => {
    const x = 40 + i * 240;
    elements.push(rect(x, 90, 220, 340, col.color, "#868e96", true));
    elements.push(textEl(x + 16, 110, col.title, { fontSize: 20, align: "left", width: 180 }));
    col.items.forEach((item, j) => {
      elements.push(rect(x + 16, 160 + j * 55, 188, 42, "#ffffff", "#ced4da", true));
      elements.push(textEl(x + 28, 170 + j * 55, item, { fontSize: 14, align: "left", width: 160 }));
    });
  });
  return scene(elements);
}

function journeyMapScene(): WhiteboardScene {
  seq = 0;
  const elements: any[] = [];
  elements.push(textEl(40, 30, "Customer Journey Map", { fontSize: 28, align: "left", width: 360 }));

  const stages = [
    { label: "Aware", color: "#a5d8ff" },
    { label: "Consider", color: "#b2f2bb" },
    { label: "Decide", color: "#ffec99" },
    { label: "Use", color: "#ffc9c9" },
    { label: "Advocate", color: "#d0bfff" },
  ];
  stages.forEach((s, i) => {
    const x = 40 + i * 200;
    elements.push(rect(x, 100, 180, 90, s.color, "#868e96", true));
    elements.push(textEl(x + 20, 130, s.label, { fontSize: 18, width: 140 }));
    if (i < stages.length - 1) elements.push(arrow(x + 180, 145, [[20, 0]]));

    elements.push(rect(x, 220, 180, 100, "#ffffff", "#ced4da", true));
    elements.push(textEl(x + 14, 235, "Actions", { fontSize: 13, color: "#868e96", align: "left", width: 150 }));
    elements.push(textEl(x + 14, 260, "What the customer\ndoes here", { fontSize: 13, align: "left", width: 150 }));

    elements.push(rect(x, 340, 180, 90, "#fff5f5", "#ffa8a8", true));
    elements.push(textEl(x + 14, 355, "Pain points", { fontSize: 13, color: "#c92a2a", align: "left", width: 150 }));
    elements.push(textEl(x + 14, 380, "Friction…", { fontSize: 13, align: "left", width: 150 }));

    elements.push(rect(x, 450, 180, 90, "#ebfbee", "#8ce99a", true));
    elements.push(textEl(x + 14, 465, "Opportunities", { fontSize: 13, color: "#2b8a3e", align: "left", width: 150 }));
    elements.push(textEl(x + 14, 490, "Improve…", { fontSize: 13, align: "left", width: 150 }));
  });
  return scene(elements);
}

export function sceneForTemplate(key: WhiteboardTemplateKey | null | undefined): WhiteboardScene {
  if (key === "org_chart") return orgChartScene();
  if (key === "action_plan") return actionPlanScene();
  if (key === "journey_map") return journeyMapScene();
  return {
    ...EMPTY_WHITEBOARD_SCENE,
    elements: [],
    appState: { ...EMPTY_WHITEBOARD_SCENE.appState },
    files: {},
  };
}

export function isWhiteboardTemplateKey(v: unknown): v is WhiteboardTemplateKey {
  return typeof v === "string" && (WHITEBOARD_TEMPLATE_KEYS as readonly string[]).includes(v);
}
