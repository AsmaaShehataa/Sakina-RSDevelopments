"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";
import { site, whatsappUrl } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";

const field =
  "min-h-11 w-full border-0 bg-[#e2e2e2] px-3 type-small text-ink outline-none transition placeholder:text-ink/45 focus:ring-1 focus:ring-ink/15";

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
  const { form } = labels;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    const data = new FormData(event.currentTarget);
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
          <h3 className="type-h3 text-ink">{labels.heading}</h3>
          <p className="mt-2 type-small leading-6 text-ink/55">{labels.body}</p>

          <form className="mt-6 space-y-3" onSubmit={onSubmit}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="sr-only">{form.firstName}</span>
                <input name="firstName" placeholder={form.firstName} className={field} />
              </label>
              <label className="block">
                <span className="sr-only">{form.lastName}</span>
                <input name="lastName" placeholder={form.lastName} className={field} />
              </label>
            </div>

            <label className="block">
              <span className="sr-only">{form.email}</span>
              <input type="email" name="email" placeholder={form.email} className={field} />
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
                name="phone"
                inputMode="tel"
                placeholder={form.phone}
                className="min-h-11 w-full border-0 bg-transparent px-3 type-small text-ink outline-none placeholder:text-ink/45"
                dir="ltr"
              />
            </label>

            <label className="block">
              <span className="sr-only">{form.inquiryType}</span>
              <select
                name="type"
                defaultValue=""
                required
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
            </label>

            <label className="block">
              <span className="sr-only">{form.message}</span>
              <textarea
                name="message"
                rows={4}
                required
                placeholder={form.messagePlaceholder}
                className="w-full border-0 bg-[#e2e2e2] px-3 py-3 type-small text-ink outline-none transition placeholder:text-ink/45 focus:ring-1 focus:ring-ink/15"
              />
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

            <p className="pt-1 type-caption leading-6 text-ink/50">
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
