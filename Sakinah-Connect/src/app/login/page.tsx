"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { AuthCard } from "@/components/auth-card";
import { ApiError, api } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { Spinner } from "@/components/ui";

export default function LoginPage() {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotHint, setForgotHint] = useState(false);

  useEffect(() => {
    api("POST", "/auth/logout", {}).catch(() => null);
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setForgotHint(false);
    try {
      const info = await api<{ me: { role: string } }>("POST", "/auth/login", { email, password });
      const next = params.get("next");
      const home = info.me.role === "super_admin" || info.me.role === "manager" ? "/admin" : "/today";
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : home);
    } catch (err) {
      const e2 = err as ApiError;
      setError(e2.code === "invalid_credentials" ? t("auth.invalid") : e2.code === "membership_pending" ? t("auth.pending") : e2.code === "membership_inactive" ? t("auth.inactive") : e2.message);
      setBusy(false);
    }
  };

  return (
    <AuthCard title={t("auth.sign_in")} subtitle={t("auth.sign_in_hint")}>
      <form className="auth-form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="email">{t("auth.email")}</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />
        </div>
        <div className="field">
          <div className="auth-label-row">
            <label htmlFor="pw">{t("auth.password")}</label>
            <button type="button" className="auth-forgot" onClick={() => setForgotHint(true)}>
              {t("auth.forgot")}
            </button>
          </div>
          <div className="input-icon">
            <input
              id="pw"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? t("auth.hide_password") : t("auth.show_password")}>
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        {forgotHint && !error && (
          <div className="hint auth-forgot-hint" role="status">
            {t("auth.forgot_hint")}
          </div>
        )}
        {error && (
          <div className="field-error" role="alert">
            {error}
          </div>
        )}
        <button className="btn primary block auth-submit" type="submit" disabled={busy || !email || !password}>
          {busy ? <Spinner /> : null}
          <span>{t("auth.sign_in")}</span>
          <ArrowRight size={16} className="flip" />
        </button>
      </form>
    </AuthCard>
  );
}
