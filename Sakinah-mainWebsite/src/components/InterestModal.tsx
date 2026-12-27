"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { whatsappUrl } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { FormErrorSummary, type FormError } from "@/components/FormErrorSummary";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { usePresence } from "@/hooks/usePresence";
import { useIsClient } from "@/hooks/useIsClient";
import { isEmail, isPhone } from "@/lib/form-validate";

type InterestModalProps = {
  lang: Locale;
  open: boolean;
  onClose: () => void;
  /** When set (project pages), included in title + WhatsApp lead. */
  projectName?: string;
};

const field =
  "min-h-12 w-full border-0 bg-[#f2f2f2] px-4 type-small text-ink outline-none transition placeholder:text-ink/60 focus:ring-1 focus:ring-ink/20";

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
  const mounted = useIsClient();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<FormError[]>([]);
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const { present, shown } = usePresence(open, 240);

  useFocusTrap(open && mounted && present, dialogRef, onClose);

  useEffect(() => {
    if (!present) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [present]);

  useEffect(() => {
    if (!open || !shown) return;
    closeRef.current?.focus();
  }, [open, shown]);

  const [trackedOpen, setTrackedOpen] = useState(open);
  if (open !== trackedOpen) {
    setTrackedOpen(open);
    if (open) {
      setSent(false);
      setSending(false);
      setErrors([]);
    }
  }

  function validate(data: FormData): FormError[] {
    const next: FormError[] = [];
    const fullName = String(data.get("fullName") || "").trim();
    const phone = String(data.get("phone") || "").trim();
    const email = String(data.get("email") || "").trim();
    if (!fullName) next.push({ id: "interest-fullName", message: m.errors.fullName });
    if (!isPhone(phone)) next.push({ id: "interest-phone", message: m.errors.phone });
    if (!isEmail(email)) next.push({ id: "interest-email", message: m.errors.email });
    if (!String(data.get("purpose") || "").trim()) {
      next.push({ id: "interest-purpose", message: m.errors.purpose });
    }
    if (!String(data.get("productType") || "").trim()) {
      next.push({ id: "interest-productType", message: m.errors.productType });
    }
    if (!String(data.get("paymentMethod") || "").trim()) {
      next.push({ id: "interest-paymentMethod", message: m.errors.paymentMethod });
    }
    return next;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const nextErrors = validate(data);
    setErrors(nextErrors);
    if (nextErrors.length) return;

    setSending(true);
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

  if (!present || !mounted) return null;

  const privacyHref = localePath(lang, "/privacy-policy");
  const termsHref = localePath(lang, "/terms-and-conditions");

  return createPortal(
    <div
      className={`fixed inset-0 z-[300] flex items-center justify-center p-4 transition-opacity duration-[240ms] ease-out motion-reduce:transition-none sm:p-6 ${
        shown ? "opacity-100" : "opacity-0"
      }`}
      role="presentation"
    >
      <button
        type="button"
        className="absolute inset-0 bg-ink/70"
        aria-label={m.closeAria}
        tabIndex={-1}
        onClick={onClose}
      />

      <div
        ref={dialogRef}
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
            <p className="mt-2 type-small leading-6 text-ink/70">{m.subtitle}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={m.closeAria}
            className="flex h-9 w-9 shrink-0 items-center justify-center text-ink/70 transition hover:text-ink"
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
            <form ref={formRef} className="space-y-3" onSubmit={onSubmit} noValidate>
              <FormErrorSummary id="interest-errors" title={m.errorTitle} errors={errors} />
              <label className="block">
                <span className="sr-only">{m.fullName}</span>
                <input
                  id="interest-fullName"
                  name="fullName"
                  autoComplete="name"
                  placeholder={m.fullName}
                  aria-invalid={errors.some((error) => error.id === "interest-fullName")}
                  aria-describedby={
                    errors.some((error) => error.id === "interest-fullName")
                      ? "interest-fullName-error"
                      : undefined
                  }
                  className={field}
                />
                {errors.some((error) => error.id === "interest-fullName") ? (
                  <p id="interest-fullName-error" className="mt-1 type-caption text-[#8b4513]">
                    {m.errors.fullName}
                  </p>
                ) : null}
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
                  id="interest-phone"
                  name="phone"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder={m.phone}
                  aria-invalid={errors.some((error) => error.id === "interest-phone")}
                  className="min-h-12 w-full border-0 bg-transparent px-3 type-small text-ink outline-none placeholder:text-ink/60"
                  dir="ltr"
                />
              </label>
              {errors.some((error) => error.id === "interest-phone") ? (
                <p id="interest-phone-error" className="type-caption text-[#8b4513]">
                  {m.errors.phone}
                </p>
              ) : null}

              <label className="block">
                <span className="sr-only">{m.email}</span>
                <input
                  id="interest-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder={m.email}
                  aria-invalid={errors.some((error) => error.id === "interest-email")}
                  className={field}
                />
                {errors.some((error) => error.id === "interest-email") ? (
                  <p id="interest-email-error" className="mt-1 type-caption text-[#8b4513]">
                    {m.errors.email}
                  </p>
                ) : null}
              </label>

              <label className="block">
                <span className="sr-only">{m.purpose}</span>
                <select
                  id="interest-purpose"
                  name="purpose"
                  defaultValue=""
                  aria-invalid={errors.some((error) => error.id === "interest-purpose")}
                  className={`${field} appearance-none bg-[#f2f2f2]`}
                >
                  <option value="" disabled>
                    {m.purpose}
                  </option>
                  {m.purposes.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                {errors.some((error) => error.id === "interest-purpose") ? (
                  <p id="interest-purpose-error" className="mt-1 type-caption text-[#8b4513]">
                    {m.errors.purpose}
                  </p>
                ) : null}
              </label>

              <label className="block">
                <span className="sr-only">{m.productType}</span>
                <select
                  id="interest-productType"
                  name="productType"
                  defaultValue=""
                  aria-invalid={errors.some((error) => error.id === "interest-productType")}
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
                {errors.some((error) => error.id === "interest-productType") ? (
                  <p id="interest-productType-error" className="mt-1 type-caption text-[#8b4513]">
                    {m.errors.productType}
                  </p>
                ) : null}
              </label>

              <label className="block">
                <span className="sr-only">{m.paymentMethod}</span>
                <select
                  id="interest-paymentMethod"
                  name="paymentMethod"
                  defaultValue=""
                  aria-invalid={errors.some((error) => error.id === "interest-paymentMethod")}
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
                {errors.some((error) => error.id === "interest-paymentMethod") ? (
                  <p id="interest-paymentMethod-error" className="mt-1 type-caption text-[#8b4513]">
                    {m.errors.paymentMethod}
                  </p>
                ) : null}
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

              <p className="pt-1 text-center type-caption leading-6 text-ink/70">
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
