"use client";

import { FormEvent, useState } from "react";
import { inquiryTypes, site } from "@/data/site";

export function Contact() {
  const [sending, setSending] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    const data = new FormData(event.currentTarget);
    const lines = [
      "رسالة من موقع سكينة",
      `الاسم: ${data.get("firstName") || ""} ${data.get("lastName") || ""}`.trim(),
      `البريد: ${data.get("email") || ""}`,
      `الهاتف: ${data.get("phone") || ""}`,
      `النوع: ${data.get("type") || ""}`,
      "",
      String(data.get("message") || ""),
    ];
    const text = encodeURIComponent(lines.filter(Boolean).join("\n"));
    window.open(`${site.whatsapp}?text=${text}`, "_blank", "noopener,noreferrer");
    setSending(false);
  }

  return (
    <section id="contact" className="bg-ink px-6 py-24 md:py-32">
      <div className="mx-auto grid max-w-7xl gap-16 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <div>
          <p className="font-display text-sm tracking-[0.28em] text-accent">تواصل معنا</p>
          <div className="mt-5 h-0.5 w-10 bg-accent" />
          <h2 className="mt-8 font-display text-4xl text-white md:text-5xl">نحن هنا من أجلك</h2>
          <p className="mt-5 max-w-md text-base leading-8 text-stone">
            نحن هنا لتقديم الدعم والإجابة على جميع استفساراتك.
          </p>

          <dl className="mt-12 space-y-8 text-sm">
            <div>
              <dt className="text-white/45">المقر الرئيسي</dt>
              <dd className="mt-2 text-white">{site.address}</dd>
            </div>
            <div>
              <dt className="text-white/45">مواعيد العمل</dt>
              <dd className="mt-2 text-white">{site.hours}</dd>
            </div>
            <div>
              <dt className="text-white/45">رقم الهاتف</dt>
              <dd className="mt-2">
                <a href={site.phoneHref} className="text-white transition hover:text-accent" dir="ltr">
                  {site.phone}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-white/45">البريد الإلكتروني</dt>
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
        </div>

        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="sr-only">اسم العائلة</span>
              <input
                name="lastName"
                placeholder="اسم العائلة"
                className="min-h-12 w-full border border-white/15 bg-transparent px-4 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-accent"
              />
            </label>
            <label className="block">
              <span className="sr-only">الاسم الأول</span>
              <input
                name="firstName"
                placeholder="الاسم الأول"
                className="min-h-12 w-full border border-white/15 bg-transparent px-4 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-accent"
              />
            </label>
          </div>
          <label className="block">
            <span className="sr-only">البريد الإلكتروني</span>
            <input
              type="email"
              name="email"
              placeholder="البريد الإلكتروني"
              className="min-h-12 w-full border border-white/15 bg-transparent px-4 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-accent"
            />
          </label>
          <label className="block">
            <span className="sr-only">رقم الهاتف</span>
            <input
              name="phone"
              placeholder="رقم الهاتف"
              className="min-h-12 w-full border border-white/15 bg-transparent px-4 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-accent"
              dir="ltr"
            />
          </label>
          <label className="block">
            <span className="sr-only">نوع الاستفسار</span>
            <select
              name="type"
              defaultValue=""
              required
              className="min-h-12 w-full border border-white/15 bg-ink px-4 text-sm text-white outline-none transition focus:border-accent"
            >
              <option value="" disabled>
                نوع الاستفسار
              </option>
              {inquiryTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="sr-only">رسالتك</span>
            <textarea
              name="message"
              rows={5}
              required
              placeholder="اكتب رسالتك هنا"
              className="w-full border border-white/15 bg-transparent px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-accent"
            />
          </label>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="submit"
              disabled={sending}
              className="inline-flex min-h-12 items-center justify-center bg-white px-8 text-sm text-ink transition hover:bg-accent disabled:opacity-60"
            >
              إرسال
            </button>
            <a
              href={site.whatsapp}
              target="_blank"
              rel="noreferrer"
              className="text-sm text-white/70 underline-offset-4 transition hover:text-white hover:underline"
            >
              تواصل عبر واتساب
            </a>
          </div>
          <p className="pt-2 text-xs leading-6 text-white/40">
            بإرسال رسالتك، تكون قد وافقت على سياسة الخصوصية والشروط والأحكام.
          </p>
        </form>
      </div>
    </section>
  );
}
