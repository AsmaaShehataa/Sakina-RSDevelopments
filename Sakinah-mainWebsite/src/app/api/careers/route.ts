import { NextResponse } from "next/server";
import { createStrapiCareer } from "@/lib/strapi";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 8;
const MAX_CV_BYTES = 10 * 1024 * 1024; // 10 MB
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_CV_EXT = /\.(pdf|doc|docx)$/i;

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

const clean = (value: FormDataEntryValue | null, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export async function POST(request: Request) {
  if (isRateLimited(clientIp(request))) {
    return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
  }

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid form data" }, { status: 400 });
  }

  const fullName = clean(incoming.get("fullName"), 120);
  const email = clean(incoming.get("email"), 160);
  const phone = clean(incoming.get("phone"), 40);

  if (!fullName) {
    return NextResponse.json({ ok: false, error: "fullName is required" }, { status: 400 });
  }
  if (!email || !EMAIL_RE.test(email)) {
    return NextResponse.json({ ok: false, error: "Valid email is required" }, { status: 400 });
  }
  if (!phone) {
    return NextResponse.json({ ok: false, error: "phone is required" }, { status: 400 });
  }

  const payload = {
    fullName,
    email,
    phone,
    jobTitle: clean(incoming.get("jobTitle"), 120) || undefined,
    jobCode: clean(incoming.get("jobCode"), 60) || undefined,
    experience: clean(incoming.get("experience"), 80) || undefined,
    additionalInfo: clean(incoming.get("additional"), 2000) || undefined,
  };

  const outgoing = new FormData();
  outgoing.append("data", JSON.stringify(payload));

  const cv = incoming.get("cv");
  if (cv instanceof File && cv.size > 0) {
    if (!ALLOWED_CV_EXT.test(cv.name)) {
      return NextResponse.json(
        { ok: false, error: "CV must be a PDF or Word document (.pdf, .doc, .docx)" },
        { status: 400 },
      );
    }
    if (cv.size > MAX_CV_BYTES) {
      return NextResponse.json(
        { ok: false, error: "CV file exceeds the 10 MB limit" },
        { status: 400 },
      );
    }
    outgoing.append("cv", cv, cv.name);
  }

  const result = await createStrapiCareer(outgoing);
  if (!result.ok) {
    return NextResponse.json({ ok: false }, { status: result.status });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
