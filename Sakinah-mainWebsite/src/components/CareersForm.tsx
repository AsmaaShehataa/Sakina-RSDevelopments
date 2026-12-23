"use client";

import { FormEvent, useState } from "react";
import { site, whatsappUrl } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";

export function CareersForm({
  lang,
  labels,
}: {
  lang: Locale;
  labels: Dictionary["pages"]["careers"];
}) {
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<"idle" | "sent" | "error">("idle");
  const form = labels.form;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    setSending(true);
    setStatus("idle");
    const data = new FormData(formEl);
    const file = data.get("cv");
    const fileName = file instanceof File && file.name ? file.name : "";

    const lines = [
      labels.whatsappTitle,
      `${form.fullName}: ${data.get("fullName") || ""}`,
      `${form.email}: ${data.get("email") || ""}`,
      `${form.phone}: ${data.get("phone") || ""}`,
      `${form.jobTitle}: ${data.get("jobTitle") || ""}`,
      `${form.jobCode}: ${data.get("jobCode") || ""}`,
      `${form.experience}: ${data.get("experience") || ""}`,
      fileName ? `${form.cv}: ${fileName}` : "",
      "",
      String(data.get("additional") || ""),
      "",
      form.cvNote,
    ];
    const waHref = whatsappUrl(lines.filter(Boolean).join("\n"), site.careersWhatsappPhone);

    try {
      const res = await fetch("/api/careers", {
        method: "POST",
        body: data,
      });
      if (res.ok) {
        setStatus("sent");
        formEl.reset();
      } else {
        setStatus("error");
      }
    } catch {
      setStatus("error");
    }

    window.open(waHref, "_blank", "noopener,noreferrer");
    setSending(false);
  }

  const field =
    "min-h-12 w-full border border-white/25 bg-white/5 px-4 type-small text-white outline-none transition placeholder:text-white/45 focus:border-accent";

  return (
    <form className="mx-auto mt-10 max-w-xl space-y-4" onSubmit={onSubmit}>
      <label className="block">
        <span className="sr-only">{form.fullName}</span>
        <input name="fullName" required placeholder={form.fullName} className={field} />
      </label>
      <label className="block">
        <span className="sr-only">{form.email}</span>
        <input type="email" name="email" required placeholder={form.email} className={field} />
      </label>
      <label className="block">
        <span className="sr-only">{form.phone}</span>
        <input name="phone" required placeholder={form.phone} className={field} dir="ltr" />
      </label>
      <label className="block">
        <span className="sr-only">{form.jobTitle}</span>
        <input name="jobTitle" placeholder={form.jobTitle} className={field} />
      </label>
      <label className="block">
        <span className="sr-only">{form.jobCode}</span>
        <input name="jobCode" placeholder={form.jobCode} className={field} />
      </label>
      <label className="block">
        <span className="sr-only">{form.experience}</span>
        <input name="experience" placeholder={form.experience} className={field} />
      </label>
      <label className="block">
        <span className="mb-2 block type-small text-white/70">{form.cv}</span>
        <input
          type="file"
          name="cv"
          accept=".pdf,.doc,.docx"
          className="w-full type-small text-white/80 file:me-4 file:border-0 file:bg-white file:px-4 file:py-2 file:text-[length:var(--text-small)] file:text-ink"
        />
      </label>
      <label className="block">
        <span className="sr-only">{form.additional}</span>
        <textarea
          name="additional"
          rows={4}
          placeholder={form.additional}
          className="w-full border border-white/25 bg-white/5 px-4 py-3 type-small text-white outline-none transition placeholder:text-white/45 focus:border-accent"
        />
      </label>
      <button
        type="submit"
        disabled={sending}
        className="inline-flex min-h-12 items-center justify-center bg-white px-10 type-ui text-ink transition hover:bg-accent disabled:opacity-60"
      >
        {form.submit}
      </button>
      {status === "sent" ? (
        <p className="type-small text-emerald-300" role="status">
          {lang === "ar"
            ? "تم استلام طلبك والسيرة الذاتية بنجاح."
            : "Your application and CV have been submitted successfully."}
        </p>
      ) : null}
      {status === "error" ? (
        <p className="type-small text-amber-300" role="alert">
          {lang === "ar"
            ? "تعذر حفظ الطلب الآن — يمكنك إرساله مباشرة عبر واتساب."
            : "Could not save the application right now — you can still send it directly via WhatsApp."}
        </p>
      ) : null}
      <p className="type-caption leading-6 text-white/55">
        {form.consentBefore}{" "}
        <a
          href={localePath(lang, "/privacy-policy")}
          className="underline underline-offset-2 hover:text-white"
        >
          {form.privacy}
        </a>{" "}
        |{" "}
        <a
          href={localePath(lang, "/terms-and-conditions")}
          className="underline underline-offset-2 hover:text-white"
        >
          {form.terms}
        </a>
      </p>
      <p className="type-caption leading-6 text-white/45">{form.cvNote}</p>
    </form>
  );
}
