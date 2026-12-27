"use client";

import { FormEvent, useState } from "react";
import { site, whatsappUrl } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { FormErrorSummary, type FormError } from "@/components/FormErrorSummary";
import { isEmail, isPhone } from "@/lib/form-validate";

export function CareersForm({
  lang,
  labels,
}: {
  lang: Locale;
  labels: Dictionary["pages"]["careers"];
}) {
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<"idle" | "sent" | "error">("idle");
  const [errors, setErrors] = useState<FormError[]>([]);
  const form = labels.form;

  function validate(data: FormData): FormError[] {
    const next: FormError[] = [];
    const fullName = String(data.get("fullName") || "").trim();
    const email = String(data.get("email") || "").trim();
    const phone = String(data.get("phone") || "").trim();
    if (!fullName) next.push({ id: "careers-fullName", message: form.errors.fullName });
    if (!isEmail(email)) next.push({ id: "careers-email", message: form.errors.email });
    if (!isPhone(phone)) next.push({ id: "careers-phone", message: form.errors.phone });
    return next;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const data = new FormData(formEl);
    const nextErrors = validate(data);
    setErrors(nextErrors);
    if (nextErrors.length) return;

    setSending(true);
    setStatus("idle");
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
    "min-h-12 w-full border border-white/25 bg-white/5 px-4 type-small text-white outline-none transition placeholder:text-white/55 focus:border-accent";
  const errorFor = (id: string) => errors.find((error) => error.id === id)?.message;

  return (
    <form className="mx-auto mt-10 max-w-xl space-y-4" onSubmit={onSubmit} noValidate>
      <FormErrorSummary
        id="careers-errors"
        title={form.errorTitle}
        errors={errors}
        tone="dark"
      />
      <label className="block">
        <span className="sr-only">{form.fullName}</span>
        <input
          id="careers-fullName"
          name="fullName"
          autoComplete="name"
          placeholder={form.fullName}
          aria-invalid={Boolean(errorFor("careers-fullName"))}
          aria-describedby={errorFor("careers-fullName") ? "careers-fullName-error" : undefined}
          className={field}
        />
        {errorFor("careers-fullName") ? (
          <p id="careers-fullName-error" className="mt-1 type-caption text-amber-200">
            {errorFor("careers-fullName")}
          </p>
        ) : null}
      </label>
      <label className="block">
        <span className="sr-only">{form.email}</span>
        <input
          id="careers-email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder={form.email}
          aria-invalid={Boolean(errorFor("careers-email"))}
          aria-describedby={errorFor("careers-email") ? "careers-email-error" : undefined}
          className={field}
        />
        {errorFor("careers-email") ? (
          <p id="careers-email-error" className="mt-1 type-caption text-amber-200">
            {errorFor("careers-email")}
          </p>
        ) : null}
      </label>
      <label className="block">
        <span className="sr-only">{form.phone}</span>
        <input
          id="careers-phone"
          name="phone"
          autoComplete="tel"
          placeholder={form.phone}
          aria-invalid={Boolean(errorFor("careers-phone"))}
          aria-describedby={errorFor("careers-phone") ? "careers-phone-error" : undefined}
          className={field}
          dir="ltr"
        />
        {errorFor("careers-phone") ? (
          <p id="careers-phone-error" className="mt-1 type-caption text-amber-200">
            {errorFor("careers-phone")}
          </p>
        ) : null}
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
          className="w-full border border-white/25 bg-white/5 px-4 py-3 type-small text-white outline-none transition placeholder:text-white/55 focus:border-accent"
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
      <p className="type-caption leading-6 text-white/70">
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
      <p className="type-caption leading-6 text-white/70">{form.cvNote}</p>
    </form>
  );
}
