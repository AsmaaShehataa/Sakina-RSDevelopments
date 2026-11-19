"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AuthCard } from "@/components/auth-card";
import { useT } from "@/lib/client/i18n";
import { Spinner } from "@/components/ui";

export default function ForgotPasswordPage() {
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    // No outbound email in this workspace — confirm the request and point people to Super Admin.
    await new Promise((r) => setTimeout(r, 350));
    setSent(true);
    setBusy(false);
  };

  if (sent) {
    return (
      <AuthCard title={t("forgot.sent_title")} subtitle={t("forgot.sent_hint")}>
        <p className="muted small" style={{ marginTop: 0 }}>
          {t("forgot.sent_email", { email: email.trim() })}
        </p>
        <Link className="btn primary block auth-submit" href="/login">
          <span>{t("auth.back_to_sign_in")}</span>
          <ArrowRight size={16} className="flip" />
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("forgot.title")} subtitle={t("forgot.hint")}>
      <form className="auth-form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="forgot-email">{t("auth.email")}</label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="username"
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          {t("forgot.admin_note")}
        </p>
        <button className="btn primary block auth-submit" type="submit" disabled={busy || !email.trim()}>
          {busy ? <Spinner /> : null}
          <span>{t("forgot.submit")}</span>
          <ArrowRight size={16} className="flip" />
        </button>
        <Link className="auth-forgot" href="/login" style={{ alignSelf: "center" }}>
          {t("auth.back_to_sign_in")}
        </Link>
      </form>
    </AuthCard>
  );
}
