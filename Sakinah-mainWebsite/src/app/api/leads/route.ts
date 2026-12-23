import { NextResponse } from "next/server";
import { createStrapiLead, type LeadInput } from "@/lib/strapi";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 8;
const SOURCES: NonNullable<LeadInput["source"]>[] = [
  "contact",
  "interest",
  "careers",
  "newsletter",
  "project",
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** In-memory per-IP limiter. Resets when the server restarts. */
const hits = new Map<string, { count: number; resetAt: number }>();

function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

function isRateLimited(ip: string) {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_REQUESTS_PER_WINDOW;
}

const clean = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : undefined;

export async function POST(request: Request) {
  if (isRateLimited(clientIp(request))) {
    return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const fullName = clean(body.fullName, 120) ?? "";
  if (!fullName) {
    return NextResponse.json({ ok: false, error: "fullName is required" }, { status: 400 });
  }

  const email = clean(body.email, 160);
  if (email && !EMAIL_RE.test(email)) {
    return NextResponse.json({ ok: false, error: "Invalid email" }, { status: 400 });
  }

  const requestedSource = body.source as NonNullable<LeadInput["source"]>;
  const source: NonNullable<LeadInput["source"]> = SOURCES.includes(requestedSource)
    ? requestedSource
    : "contact";

  const result = await createStrapiLead({
    fullName,
    email,
    phone: clean(body.phone, 40),
    message: clean(body.message, 2000),
    source,
    projectSlug: clean(body.projectSlug, 120),
    unitNumber: clean(body.unitNumber, 60),
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false }, { status: result.status });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
