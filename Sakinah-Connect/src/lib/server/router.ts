import { pool, mapPgError } from "./db";
import { actorFromToken, SESSION_COOKIE, type Actor } from "./auth";
import { requireSuperAdmin } from "./authz";
import { AppError, unauthenticated } from "./errors";

export type Ctx = {
  req: Request;
  actor: Actor;
  params: Record<string, string>;
  query: URLSearchParams;
  ip: string;
  token?: string;
  json: () => Promise<any>;
};
export type PublicCtx = Omit<Ctx, "actor"> & { actor: Actor | null };

type Result = Response | { status?: number; body?: unknown; headers?: Record<string, string | string[]> } | unknown;
type Route = {
  method: string;
  re: RegExp;
  keys: string[];
  handler: (ctx: any) => Promise<Result>;
  public: boolean;
  idempotent: boolean;
};

const routes: Route[] = [];

export function route(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  pattern: string,
  handler: (ctx: Ctx) => Promise<Result>,
  opts: { idempotent?: boolean } = {},
) {
  add(method, pattern, handler, false, !!opts.idempotent);
}
export function publicRoute(method: "GET" | "POST", pattern: string, handler: (ctx: PublicCtx) => Promise<Result>) {
  add(method, pattern, handler as any, true, false);
}

/** `/admin` and anything under `/admin/`. Does not match `/administration`. */
export function isAdminPath(path: string): boolean {
  const normalized = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  return normalized === "/admin" || normalized.startsWith("/admin/");
}

/** Authenticated Super Admin route. Enforcement is the /admin prefix check in dispatch. */
export function adminRoute(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  pattern: string,
  handler: (ctx: Ctx) => Promise<Result>,
  opts: { idempotent?: boolean } = {},
) {
  add(method, pattern, handler, false, !!opts.idempotent);
}
function add(method: string, pattern: string, handler: Route["handler"], isPublic: boolean, idempotent: boolean) {
  const keys: string[] = [];
  const re = new RegExp("^" + pattern.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, (_m, k) => (keys.push(k), "([^/]+)")) + "/?$");
  routes.push({ method, re, keys, handler, public: isPublic, idempotent });
}

export function cookieValue(req: Request, name: string): string | undefined {
  const raw = req.headers.get("cookie");
  if (!raw) return undefined;
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
}

export function sessionCookie(token: string, expires: Date) {
  const secure = process.env.COOKIE_SECURE === "true" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expires.toUTCString()}${secure}`;
}
export function clearCookie() {
  const secure = process.env.COOKIE_SECURE === "true" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function errorResponse(e: unknown): Response {
  const err = mapPgError(e);
  if (err instanceof AppError) {
    return Response.json({ error: { code: err.code, message: err.message, details: err.details ?? null } }, { status: err.status, headers: { "cache-control": "no-store" } });
  }
  console.error("Unhandled API error:", err);
  const reveal = process.env.REVEAL_ERRORS === "true";
  const detailMsg =
    reveal && err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : null;
  return Response.json(
    {
      error: {
        code: "temporary_failure",
        message: "Something went wrong on our side. Please retry.",
        details: detailMsg ? { debug: detailMsg } : null,
      },
    },
    { status: 500, headers: { "cache-control": "no-store" } },
  );
}

function toResponse(r: Result): Response {
  if (r instanceof Response) return r;
  const o = (r ?? {}) as { status?: number; body?: unknown; headers?: Record<string, string | string[]>; __raw?: boolean };
  if (o && typeof o === "object" && "__raw" in o) {
    const h = new Headers({ "cache-control": "no-store" });
    for (const [k, v] of Object.entries(o.headers ?? {})) for (const x of Array.isArray(v) ? v : [v]) h.append(k, x);
    return Response.json(o.body ?? { ok: true }, { status: o.status ?? 200, headers: h });
  }
  return Response.json(r ?? { ok: true }, { headers: { "cache-control": "no-store" } });
}
/** Wrap a response that needs custom status/headers (e.g. cookies). */
export const raw = (body: unknown, status = 200, headers: Record<string, string | string[]> = {}) => ({ __raw: true, body, status, headers });

function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] || req.headers.get("x-real-ip") || "local").trim();
}

/** CSRF defence: unsafe methods need our custom header (not sendable cross-site) and a same-origin Origin. */
function assertSameOrigin(req: Request) {
  if (req.headers.get("x-requested-with") !== "sakinah-build") throw new AppError(403, "csrf", "Missing request protection header.");
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    try {
      if (new URL(origin).host !== host) throw new Error("x");
    } catch {
      throw new AppError(403, "csrf", "Cross-site requests are not allowed.");
    }
  }
}

const MAX_BODY = 27 * 1024 * 1024;

export async function dispatch(req: Request, segments: string[]): Promise<Response> {
  try {
    const path = "/" + segments.map(decodeURIComponent).join("/");
    const method = req.method.toUpperCase();
    if (!["GET", "HEAD"].includes(method)) {
      assertSameOrigin(req);
      const len = Number(req.headers.get("content-length") || 0);
      if (len > MAX_BODY) throw new AppError(413, "file_too_large", "The request is too large.");
    }
    let matched: { route: Route; params: Record<string, string> } | null = null;
    let pathExists = false;
    for (const r of routes) {
      const m = r.re.exec(path);
      if (!m) continue;
      pathExists = true;
      if (r.method !== method) continue;
      matched = { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]])) };
      break;
    }
    if (!matched) throw new AppError(pathExists ? 405 : 404, pathExists ? "method_not_allowed" : "not_found", pathExists ? "Method not allowed." : "Not found.");

    const token = cookieValue(req, SESSION_COOKIE);
    const actor = await actorFromToken(pool(), token);
    if (!matched.route.public && !actor) throw unauthenticated();
    if (isAdminPath(path)) {
      if (!actor) throw unauthenticated();
      requireSuperAdmin(actor);
    }
    const url = new URL(req.url);
    let cached: any;
    const ctx: PublicCtx = {
      req,
      actor,
      params: matched.params,
      query: url.searchParams,
      ip: clientIp(req),
      token,
      json: async () => {
        if (cached !== undefined) return cached;
        const text = await req.text();
        if (!text) return (cached = {});
        try {
          return (cached = JSON.parse(text));
        } catch {
          throw new AppError(400, "bad_json", "The request body is not valid JSON.");
        }
      },
    };

    const idemKey = matched.route.idempotent ? req.headers.get("idempotency-key")?.slice(0, 120) : undefined;
    if (idemKey && actor) {
      const ins = await pool().query(
        `insert into idempotency_keys (member_id, key, method, path, status) values ($1,$2,$3,$4,0) on conflict do nothing returning key`,
        [actor.id, idemKey, method, path],
      );
      if (!ins.rowCount) {
        const prev = (await pool().query(`select * from idempotency_keys where member_id=$1 and key=$2`, [actor.id, idemKey])).rows[0];
        if (prev.method !== method || prev.path !== path) throw new AppError(422, "idempotency_mismatch", "That idempotency key was used for a different request.");
        if (prev.status === 0) throw new AppError(409, "request_in_progress", "The same request is still being processed.");
        return Response.json(prev.response, { status: prev.status, headers: { "idempotent-replay": "true", "cache-control": "no-store" } });
      }
      try {
        const out = toResponse(await matched.route.handler(ctx));
        const body = await out.clone().json().catch(() => null);
        if (out.status < 300) await pool().query(`update idempotency_keys set status=$3, response=$4 where member_id=$1 and key=$2`, [actor.id, idemKey, out.status, JSON.stringify(body)]);
        else await pool().query(`delete from idempotency_keys where member_id=$1 and key=$2`, [actor.id, idemKey]);
        return out;
      } catch (e) {
        await pool().query(`delete from idempotency_keys where member_id=$1 and key=$2`, [actor.id, idemKey]);
        throw e;
      }
    }
    return toResponse(await matched.route.handler(ctx));
  } catch (e) {
    return errorResponse(e);
  }
}
