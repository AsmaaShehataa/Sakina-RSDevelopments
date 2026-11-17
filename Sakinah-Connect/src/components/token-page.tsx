"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { AuthCard } from "./auth-card";
import { ApiError, api, get } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { Spinner } from "./ui";

export function TokenPage({ kind, token }: { kind: "activate" | "reset"; token: string }) {
  const { t } = useT();
  const router = useRouter();
  const [info, setInfo] = useState<{ display_name: string; email_hint: string | null } | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    get(`/auth/${kind}/${token}`).then(setInfo).catch((e: ApiError) => setFatal(e.code === "link_expired" ? t("link.expired") : e.code === "link_used" ? t("link.used") : t("link.invalid")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, token]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw.length < 10) return setError(t("auth.password_short"));
    if (pw !== confirm) return setError(t("auth.password_mismatch"));
    setBusy(true);
    try {
      await api("POST", `/auth/${kind}/${token}`, kind === "activate" ? { email, password: pw } : { password: pw });
      setDone(true);
    } catch (err) {
      const x = err as ApiError;
      setError(x.code === "identity_mismatch" ? t("link.identity_mismatch") : x.message);
      setBusy(false);
    }
  };

  const title = kind === "activate" ? t("activate.title") : t("reset.title");
  if (fatal)
    return (
      <AuthCard title={title}>
        <div className="notice error">{fatal}</div>
        <button className="btn block" onClick={() => router.replace("/login")}>
          {t("auth.back_to_sign_in")}
        </button>
      </AuthCard>
    );
  if (done)
    return (
      <AuthCard title={t(kind === "activate" ? "activate.done" : "reset.done")}>
        <button className="btn primary block" onClick={() => router.replace("/login")}>
          {t("auth.sign_in")}
        </button>
      </AuthCard>
    );
  return (
    <AuthCard title={title} subtitle={kind === "activate" ? t("activate.hint", { name: info?.display_name ?? "" }) : t("reset.hint")}>
      {!info ? (
        <div className="center">
          <Spinner size={20} />
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          {kind === "activate" && (
            <div className="field">
              <label htmlFor="e">{t("auth.email")}</label>
              <input id="e" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={info.email_hint ?? ""} required autoFocus />
              <div className="hint">{t("activate.email_hint")}</div>
            </div>
          )}
          <div className="field">
            <label htmlFor="p1">{t("auth.new_password")}</label>
            <div className="input-icon">
              <input id="p1" type={show ? "text" : "password"} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={t("auth.new_password_ph")} autoFocus={kind === "reset"} />
              <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? t("auth.hide_password") : t("auth.show_password")}>
                {show ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>
          <div className="field">
            <label htmlFor="p2">{t("auth.confirm_password")}</label>
            <input id="p2" type={show ? "text" : "password"} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={t("auth.confirm_password_ph")} />
          </div>
          {error && (
            <div className="field-error" role="alert">
              {error}
            </div>
          )}
          <button className="btn primary block" disabled={busy} type="submit">
            {busy && <Spinner />}
            {t("auth.save_password")}
            <ArrowRight size={15} className="flip" />
          </button>
          <p className="muted small center" style={{ marginTop: 12 }}>
            {t("reset.signs_out")}
          </p>
        </form>
      )}
    </AuthCard>
  );
}
