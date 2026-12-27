"use client";

import { FormEvent, useState } from "react";
import { whatsappUrl } from "@/data/site";
import type { Dictionary } from "@/i18n/dictionaries";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Footer email signup — validates client-side, then opens WhatsApp with the lead. */
export function FooterNewsletter({ labels }: { labels: Dictionary["footer"] }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      setError(labels.newsletterInvalid);
      setSuccess(false);
      return;
    }
    setError("");
    setSuccess(true);
    fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ fullName: value, email: value, source: "newsletter" }),
    }).catch(() => {});
    window.open(
      whatsappUrl(`${labels.newsletterHeading}\n${value}`),
      "_blank",
      "noopener,noreferrer",
    );
  }

  if (success) {
    return (
      <p className="type-small leading-6 text-accent" role="status">
        {labels.newsletterSuccess}
      </p>
    );
  }

  return (
    <form className="w-full max-w-sm" onSubmit={onSubmit} noValidate>
      <p className="type-h4 text-white">{labels.newsletterHeading}</p>
      <div className="mt-4 flex min-h-12 overflow-hidden border border-white/20">
        <input
          type="email"
          name="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError("");
          }}
          placeholder={labels.newsletterPlaceholder}
          autoComplete="email"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "footer-newsletter-error" : undefined}
          className="min-w-0 flex-1 bg-transparent px-4 type-small text-white outline-none placeholder:text-white/55"
          dir="ltr"
        />
        <button
          type="submit"
          className="shrink-0 bg-white px-4 type-ui text-ink transition hover:bg-accent hover:text-white"
        >
          {labels.newsletterSubmit}
        </button>
      </div>
      {error ? (
        <p id="footer-newsletter-error" className="mt-2 type-caption text-red-300" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
