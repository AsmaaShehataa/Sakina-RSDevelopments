"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";
import { site, whatsappUrl } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { BlurFade } from "@/components/ui/blur-fade";
import { FormErrorSummary, type FormError } from "@/components/FormErrorSummary";
import { isEmail, isPhone } from "@/lib/form-validate";

const field =
  "min-h-11 w-full border-0 bg-[#e2e2e2] px-3 type-small text-ink outline-none transition placeholder:text-ink/60 focus:ring-1 focus:ring-ink/15";

/**
 * Saqeefah-style contact form band — white form card over a full-bleed photo.
 * The heading lives on the form card only.
 */
export function Contact({
  labels,
  lang,
  backgroundImage = "/images/contact-bg.jpg",
  /** When false, only the form card (contact page — details live in ContactBrief). */
  showSideDetails = true,
}: {
  labels: Dictionary["contact"];
  lang?: Locale;
  backgroundImage?: string;
  showSideDetails?: boolean;
}) {
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<FormError[]>([]);
  const { form } = labels;

  function validate(data: FormData): FormError[] {
    const next: FormError[] = [];
    const email = String(data.get("email") || "").trim();
    const phone = String(data.get("phone") || "").trim();
    const type = String(data.get("type") || "").trim();
    const message = String(data.get("message") || "").trim();

    if (!email && !phone) {
      next.push({ id: "contact-email", message: form.errors.contact });
    } else {
      if (email && !isEmail(email)) {
        next.push({ id: "contact-email", message: form.errors.email });
      }
      if (phone && !isPhone(phone)) {
        next.push({ id: "contact-phone", message: form.errors.phone });
      }
    }
    if (!type) next.push({ id: "contact-type", message: form.errors.type });
    if (!message) next.push({ id: "contact-message", message: form.errors.message });
    return next;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const nextErrors = validate(data);
    setErrors(nextErrors);
    if (nextErrors.length) return;

    setSending(true);
    const msg = labels.whatsappMessage;
    const phoneRaw = String(data.get("phone") || "").trim();
    const phone = phoneRaw ? `${form.phoneCode} ${phoneRaw}` : "";
    const fullName = `${data.get("firstName") || ""} ${data.get("lastName") || ""}`.trim();
    const email = String(data.get("email") || "").trim();
    const messageText = String(data.get("message") || "").trim();
    const lines = [
      msg.title,
      `${msg.name}: ${fullName}`.trim(),
      `${msg.email}: ${email}`,
      `${msg.phone}: ${phone}`,
      `${msg.type}: ${data.get("type") || ""}`,
      "",
      messageText,
    ];
    fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        fullName: fullName || email || phone || "Website Visitor",
        email: email || undefined,
        phone: phone || undefined,
        message: messageText || undefined,
        source: "contact",
      }),
    }).catch(() => {});
    window.open(
      whatsappUrl(lines.filter(Boolean).join("\n"), site.contactWhatsappPhone),
      "_blank",
      "noopener,noreferrer",
    );
    setSending(false);
  }

  const privacyHref = lang ? localePath(lang, "/privacy-policy") : "/privacy-policy";
  const termsHref = lang ? localePath(lang, "/terms-and-conditions") : "/terms-and-conditions";
  const errorFor = (id: string) => errors.find((error) => error.id === id)?.message;

  return (
    <section id="contact" className="relative isolate overflow-hidden px-6 py-14 md:py-16">
      <Image
        src={backgroundImage}
        alt=""
        fill
        className="-z-20 object-cover"
        sizes="100vw"
      />
      <div className="absolute inset-0 -z-10 bg-ink/35" />

      <div
        className={`relative z-10 mx-auto grid max-w-7xl gap-10 ${
          showSideDetails
            ? "lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)] lg:items-center"
            : "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]"
        }`}
      >
        <div aria-hidden className="hidden lg:block" />

        <div className="bg-white px-7 py-9 shadow-[0_0_10px_rgba(124,123,123,0.55)] md:px-8 md:py-10">
          <BlurFade inView direction="up" duration={0.55} blur="8px" offset={8}>
            <h3 className="type-h3 text-ink">{labels.heading}</h3>
          </BlurFade>
          <p className="mt-2 type-small leading-6 text-ink/70">{labels.body}</p>

          <form className="mt-6 space-y-3" onSubmit={onSubmit} noValidate>
            <FormErrorSummary id="contact-errors" title={form.errorTitle} errors={errors} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="sr-only">{form.firstName}</span>
                <input
                  id="contact-firstName"
                  name="firstName"
                  autoComplete="given-name"
                  placeholder={form.firstName}
                  className={field}
                />
              </label>
              <label className="block">
                <span className="sr-only">{form.lastName}</span>
                <input
                  id="contact-lastName"
                  name="lastName"
                  autoComplete="family-name"
                  placeholder={form.lastName}
                  className={field}
                />
              </label>
            </div>

            <label className="block">
              <span className="sr-only">{form.email}</span>
              <input
                id="contact-email"
                type="email"
                name="email"
                autoComplete="email"
                placeholder={form.email}
                aria-invalid={Boolean(errorFor("contact-email"))}
                aria-describedby={errorFor("contact-email") ? "contact-email-error" : undefined}
                className={field}
              />
              {errorFor("contact-email") ? (
                <p id="contact-email-error" className="mt-1 type-caption text-[#8b4513]">
                  {errorFor("contact-email")}
                </p>
              ) : null}
            </label>

            <label className="flex min-h-11 overflow-hidden bg-[#e2e2e2]">
              <span className="sr-only">{form.phone}</span>
              <span
                className="inline-flex shrink-0 items-center gap-1.5 border-e border-ink/10 px-3 type-small text-ink"
                dir="ltr"
                aria-hidden
              >
                <span className="text-base leading-none" title="Egypt">
                  🇪🇬
                </span>
                <span className="text-ink/70">{form.phoneCode}</span>
              </span>
              <input
                id="contact-phone"
                name="phone"
                inputMode="tel"
                autoComplete="tel"
                placeholder={form.phone}
                aria-invalid={Boolean(errorFor("contact-phone"))}
                aria-describedby={errorFor("contact-phone") ? "contact-phone-error" : undefined}
                className="min-h-11 w-full border-0 bg-transparent px-3 type-small text-ink outline-none placeholder:text-ink/60"
                dir="ltr"
              />
            </label>
            {errorFor("contact-phone") ? (
              <p id="contact-phone-error" className="type-caption text-[#8b4513]">
                {errorFor("contact-phone")}
              </p>
            ) : null}

            <label className="block">
              <span className="sr-only">{form.inquiryType}</span>
              <select
                id="contact-type"
                name="type"
                defaultValue=""
                aria-invalid={Boolean(errorFor("contact-type"))}
                aria-describedby={errorFor("contact-type") ? "contact-type-error" : undefined}
                className={`${field} appearance-none`}
              >
                <option value="" disabled>
                  {form.inquiryType}
                </option>
                {labels.inquiryTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
              {errorFor("contact-type") ? (
                <p id="contact-type-error" className="mt-1 type-caption text-[#8b4513]">
                  {errorFor("contact-type")}
                </p>
              ) : null}
            </label>

            <label className="block">
              <span className="sr-only">{form.message}</span>
              <textarea
                id="contact-message"
                name="message"
                rows={4}
                placeholder={form.messagePlaceholder}
                aria-invalid={Boolean(errorFor("contact-message"))}
                aria-describedby={errorFor("contact-message") ? "contact-message-error" : undefined}
                className="w-full border-0 bg-[#e2e2e2] px-3 py-3 type-small text-ink outline-none transition placeholder:text-ink/60 focus:ring-1 focus:ring-ink/15"
              />
              {errorFor("contact-message") ? (
                <p id="contact-message-error" className="mt-1 type-caption text-[#8b4513]">
                  {errorFor("contact-message")}
                </p>
              ) : null}
            </label>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="submit"
                disabled={sending}
                className="inline-flex min-h-10 items-center justify-center bg-ink px-7 type-ui text-white transition hover:bg-accent disabled:opacity-60"
              >
                {form.submit}
              </button>
              <a
                href={whatsappUrl(undefined, site.contactWhatsappPhone)}
                target="_blank"
                rel="noreferrer"
                className="type-ui text-ink/70 underline-offset-4 transition hover:text-ink hover:underline"
              >
                {form.whatsapp}
              </a>
            </div>

            <p className="pt-1 type-caption leading-6 text-ink/70">
              {form.consentBefore}{" "}
              <a href={privacyHref} className="underline underline-offset-2 hover:text-ink">
                {form.privacy}
              </a>{" "}
              {form.consentAnd}{" "}
              <a href={termsHref} className="underline underline-offset-2 hover:text-ink">
                {form.terms}
              </a>
            </p>
          </form>
        </div>
      </div>
    </section>
  );
}
