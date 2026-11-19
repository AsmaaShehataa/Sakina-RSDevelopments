"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AuthCard } from "@/components/auth-card";
import { ApiError, api } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { Spinner } from "@/components/ui";

export default function ForgotPasswordPage() {
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [resetUrl, setResetUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ ok: boolean; reset_url?: string }>("POST", "/auth/forgot", {
        email: email.trim(),
      });
      setResetUrl(res.reset_url ?? null);
      setSent(true);
    } catch (err) {
      const ae = err as ApiError;
      setError(ae.code === "too_many_attempts" ? ae.message : t("forgot.error"));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AuthCard title={t("forgot.sent_title")} subtitle={t("forgot.sent_hint")}>
        <p className="muted small" style={{ marginTop: 0 }}>
          {t("forgot.sent_email", { email: email.trim() })}
        </p>
        {resetUrl ? (
          <div className="stack" style={{ gap: 10, marginBottom: 12 }}>
            <p className="muted small" style={{ margin: 0 }}>
              {t("forgot.dev_link_hint")}
            </p>
            <a className="btn primary block auth-submit" href={resetUrl}>
              <span>{t("forgot.open_reset")}</span>
              <ArrowRight size={16} className="flip" />
            </a>
            <code className="muted tiny" style={{ wordBreak: "break-all" }}>
              {resetUrl}
            </code>
          </div>
        ) : (
          <p className="muted small">{t("forgot.admin_followup")}</p>
        )}
        <Link className="btn block auth-submit" href="/login">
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
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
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
