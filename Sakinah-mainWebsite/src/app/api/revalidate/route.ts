import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { STRAPI_CACHE_TAG } from "@/lib/strapi";

/**
 * Called by a Strapi webhook after an entry is published, updated, or deleted.
 * Requires the `x-revalidate-secret` header to equal REVALIDATE_SECRET.
 */
export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || request.headers.get("x-revalidate-secret") !== secret) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  revalidateTag(STRAPI_CACHE_TAG, "max");
  return NextResponse.json({ ok: true, revalidated: true, now: Date.now() });
}
