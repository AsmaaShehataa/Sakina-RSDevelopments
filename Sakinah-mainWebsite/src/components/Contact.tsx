"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";
import { Reveal } from "@/components/Reveal";
import { site, whatsappUrl } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";

export function Contact({
  labels,
  lang,
  /** Photo background like the live contact / project pages. */
  backgroundImage = "/images/contact-bg.jpg",
}: {
  labels: Dictionary["contact"];
  lang?: Locale;
  backgroundImage?: string;
}) {
  const [sending, setSending] = useState(false);
  const { form } = labels;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    const data = new FormData(event.currentTarget);
    const msg = labels.whatsappMessage;
    const lines = [
      msg.title,
      `${msg.name}: ${data.get("firstName") || ""} ${data.get("lastName") || ""}`.trim(),
      `${msg.email}: ${data.get("email") || ""}`,
      `${msg.phone}: ${data.get("phone") || ""}`,
      `${msg.type}: ${data.get("type") || ""}`,
      "",
      String(data.get("message") || ""),
    ];
    window.open(whatsappUrl(lines.filter(Boolean).join("\n")), "_blank", "noopener,noreferrer");
    setSending(false);
  }

  const privacyHref = lang ? localePath(lang, "/privacy-policy") : "/privacy-policy";
  const termsHref = lang ? localePath(lang, "/terms-and-conditions") : "/terms-and-conditions";

  return (
    <section id="contact" className="relative isolate overflow-hidden px-6 py-24 md:py-32">
      <Image
        src={backgroundImage}
        alt=""
        fill
        className="-z-20 object-cover"
        sizes="100vw"
      />
      <div className="absolute inset-0 -z-10 bg-ink/80" />

      <div className="mx-auto grid max-w-7xl gap-16 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <Reveal stagger staggerMs={90}>
          <p className="font-display text-sm tracking-[0.28em] text-accent">{labels.eyebrow}</p>
          <div className="mt-5 h-0.5 w-10 bg-accent" />
          <h2 className="mt-8 font-display text-4xl text-white md:text-5xl">{labels.heading}</h2>
          <p className="mt-5 max-w-md text-base leading-8 text-white/75">{labels.body}</p>

          <dl className="mt-12 space-y-8 text-sm">
            <div>
              <dt className="text-white/45">{labels.labels.headquarters}</dt>
              <dd className="mt-2 text-white">{labels.address}</dd>
            </div>
            <div>
              <dt className="text-white/45">{labels.labels.hours}</dt>
              <dd className="mt-2 text-white">{labels.hours}</dd>
            </div>
            <div>
              <dt className="text-white/45">{labels.labels.phone}</dt>
              <dd className="mt-2">
                <a href={site.phoneHref} className="text-white transition hover:text-accent" dir="ltr">
                  {site.phone}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-white/45">{labels.labels.email}</dt>
              <dd className="mt-2">
                <a
                  href={`mailto:${site.email}`}
                  className="text-white transition hover:text-accent"
                  dir="ltr"
                >
                  {site.email}
                </a>
              </dd>
            </div>
          </dl>
        </Reveal>

        <Reveal delay={140}>
        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="sr-only">{form.lastName}</span>
              <input
                name="lastName"
                placeholder={form.lastName}
                className="min-h-12 w-full border border-white/25 bg-white/5 px-4 text-sm text-white outline-none transition placeholder:text-white/45 focus:border-accent"
              />
            </label>
            <label className="block">
              <span className="sr-only">{form.firstName}</span>
              <input
                name="firstName"
                placeholder={form.firstName}
                className="min-h-12 w-full border border-white/25 bg-white/5 px-4 text-sm text-white outline-none transition placeholder:text-white/45 focus:border-accent"
              />
            </label>
          </div>
          <label className="block">
            <span className="sr-only">{form.email}</span>
            <input
              type="email"
              name="email"
              placeholder={form.email}
              className="min-h-12 w-full border border-white/25 bg-white/5 px-4 text-sm text-white outline-none transition placeholder:text-white/45 focus:border-accent"
            />
          </label>
          <label className="block">
            <span className="sr-only">{form.phone}</span>
            <input
              name="phone"
              placeholder={form.phone}
              className="min-h-12 w-full border border-white/25 bg-white/5 px-4 text-sm text-white outline-none transition placeholder:text-white/45 focus:border-accent"
              dir="ltr"
            />
          </label>
          <label className="block">
            <span className="sr-only">{form.inquiryType}</span>
            <select
              name="type"
              defaultValue=""
              required
              className="min-h-12 w-full border border-white/25 bg-ink/80 px-4 text-sm text-white outline-none transition focus:border-accent"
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
              rows={5}
              required
              placeholder={form.messagePlaceholder}
              className="w-full border border-white/25 bg-white/5 px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/45 focus:border-accent"
            />
          </label>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="submit"
              disabled={sending}
              className="inline-flex min-h-12 items-center justify-center bg-white px-8 text-sm text-ink transition hover:bg-accent disabled:opacity-60"
            >
              {form.submit}
            </button>
            <a
              href={whatsappUrl()}
              target="_blank"
              rel="noreferrer"
              className="text-sm text-white/80 underline-offset-4 transition hover:text-white hover:underline"
            >
              {form.whatsapp}
            </a>
          </div>
          <p className="pt-2 text-xs leading-6 text-white/50">
            {form.consentBefore}{" "}
            <a href={privacyHref} className="underline underline-offset-2 hover:text-white">
              {form.privacy}
            </a>{" "}
            |{" "}
            <a href={termsHref} className="underline underline-offset-2 hover:text-white">
              {form.terms}
            </a>
          </p>
        </form>
        </Reveal>
      </div>
    </section>
  );
}
