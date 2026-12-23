"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { whatsappUrl } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

type InterestModalProps = {
  lang: Locale;
  open: boolean;
  onClose: () => void;
  /** When set (project pages), included in title + WhatsApp lead. */
  projectName?: string;
};

const field =
  "min-h-12 w-full border-0 bg-[#f2f2f2] px-4 type-small text-ink outline-none transition placeholder:text-ink/40 focus:ring-1 focus:ring-ink/20";

/**
 * Saqeefah-style register-interest dialog — portaled to document.body.
 */
export function InterestModal({
  lang,
  open,
  onClose,
  projectName,
}: InterestModalProps) {
  const dict = getDictionary(lang);
  const m = dict.interestModal;
  const [mounted, setMounted] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    requestAnimationFrame(() => closeRef.current?.focus());
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setSent(false);
      setSending(false);
      formRef.current?.reset();
    }
  }, [open]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    const data = new FormData(event.currentTarget);
    const w = m.whatsapp;
    const phoneRaw = String(data.get("phone") || "").trim();
    const phone = phoneRaw ? `${m.phoneCode} ${phoneRaw}` : "";
    const fullName = String(data.get("fullName") || "").trim();
    const email = String(data.get("email") || "").trim();
    const notes = String(data.get("notes") || "").trim();
    const lines = [
      w.title,
      projectName ? `${w.project}: ${projectName}` : "",
      `${w.name}: ${fullName}`,
      `${w.phone}: ${phone}`,
      `${w.email}: ${email}`,
      `${w.purpose}: ${data.get("purpose") || ""}`,
      `${w.product}: ${data.get("productType") || ""}`,
      `${w.payment}: ${data.get("paymentMethod") || ""}`,
      "",
      `${w.notes}:`,
      notes,
    ];
    fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        fullName: fullName || email || phone || "Website Visitor",
        email: email || undefined,
        phone: phone || undefined,
        message: notes || undefined,
        source: "interest",
        projectSlug: projectName || undefined,
      }),
    }).catch(() => {});
    window.open(whatsappUrl(lines.filter(Boolean).join("\n")), "_blank", "noopener,noreferrer");
    setSending(false);
    setSent(true);
  }

  if (!open || !mounted) return null;

  const privacyHref = localePath(lang, "/privacy-policy");
  const termsHref = localePath(lang, "/terms-and-conditions");

  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-4 sm:p-6"
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0 bg-ink/70"
        aria-label={m.closeAria}
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex max-h-[min(92vh,780px)] w-full max-w-md flex-col overflow-hidden bg-white shadow-[0_24px_80px_rgb(0_0_0_/_28%)]"
      >
        <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-6 md:px-8 md:pt-8">
          <div className="min-w-0 flex-1 text-start">
            <h2 id={titleId} className="text-[1.35rem] font-bold leading-snug text-ink md:text-[1.5rem]">
              {projectName ? (
                <>
                  {m.titleWithProject}{" "}
                  <span className="text-accent">{projectName}</span>
                </>
              ) : (
                m.title
              )}
            </h2>
            <p className="mt-2 type-small leading-6 text-ink/55">{m.subtitle}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={m.closeAria}
            className="flex h-9 w-9 shrink-0 items-center justify-center text-ink/45 transition hover:text-ink"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              aria-hidden
            >
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="overflow-y-auto px-6 pb-7 pt-4 md:px-8 md:pb-8">
          {sent ? (
            <div className="py-10 text-center">
              <p className="type-h3 text-ink">{m.successTitle}</p>
              <p className="mt-3 type-body text-ink/65">{m.successBody}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-8 inline-flex min-h-12 items-center justify-center bg-ink px-8 type-ui text-white transition hover:bg-accent"
              >
                {m.close}
              </button>
            </div>
          ) : (
            <form ref={formRef} className="space-y-3" onSubmit={onSubmit}>
              <label className="block">
                <span className="sr-only">{m.fullName}</span>
                <input name="fullName" required placeholder={m.fullName} className={field} />
              </label>

              <label className="flex min-h-12 overflow-hidden bg-[#f2f2f2]">
                <span className="sr-only">{m.phone}</span>
                <span
                  className="inline-flex shrink-0 items-center gap-1.5 border-e border-ink/10 px-3 type-small text-ink"
                  dir="ltr"
                  aria-hidden
                >
                  <span className="text-base leading-none" title="Egypt">
                    🇪🇬
                  </span>
                  <span className="text-ink/70">{m.phoneCode}</span>
                </span>
                <input
                  name="phone"
                  required
                  inputMode="tel"
                  placeholder={m.phone}
                  className="min-h-12 w-full border-0 bg-transparent px-3 type-small text-ink outline-none placeholder:text-ink/40"
                  dir="ltr"
                />
              </label>

              <label className="block">
                <span className="sr-only">{m.email}</span>
                <input
                  type="email"
                  name="email"
                  required
                  placeholder={m.email}
                  className={field}
                />
              </label>

              <label className="block">
                <span className="sr-only">{m.purpose}</span>
                <select name="purpose" defaultValue="" required className={`${field} appearance-none bg-[#f2f2f2]`}>
                  <option value="" disabled>
                    {m.purpose}
                  </option>
                  {m.purposes.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="sr-only">{m.productType}</span>
                <select
                  name="productType"
                  defaultValue=""
                  required
                  className={`${field} appearance-none bg-[#f2f2f2]`}
                >
                  <option value="" disabled>
                    {m.productType}
                  </option>
                  {m.productTypes.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="sr-only">{m.paymentMethod}</span>
                <select
                  name="paymentMethod"
                  defaultValue=""
                  required
                  className={`${field} appearance-none bg-[#f2f2f2]`}
                >
                  <option value="" disabled>
                    {m.paymentMethod}
                  </option>
                  {m.paymentMethods.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="sr-only">{m.notes}</span>
                <textarea name="notes" rows={3} placeholder={m.notes} className={`${field} py-3`} />
              </label>

              <button
                type="submit"
                disabled={sending}
                className="mt-1 inline-flex min-h-12 w-full items-center justify-center bg-ink px-8 type-ui text-white transition hover:bg-accent disabled:opacity-60"
              >
                {m.submit}
              </button>

              <p className="pt-1 text-center type-caption leading-6 text-ink/55">
                {m.consentBefore}{" "}
                <a href={privacyHref} className="underline underline-offset-2 hover:text-ink">
                  {m.privacy}
                </a>{" "}
                {m.consentAnd}{" "}
                <a href={termsHref} className="underline underline-offset-2 hover:text-ink">
                  {m.terms}
                </a>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
