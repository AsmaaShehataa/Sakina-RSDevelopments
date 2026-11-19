"use client";
import Link from "next/link";
import { ArrowRight, Mail } from "lucide-react";
import { AuthCard } from "@/components/auth-card";
import { useT } from "@/lib/client/i18n";

/**
 * Public self-registration is intentionally disabled.
 * New people join via Super Admin invite → /activate/[token].
 */
export default function SignUpPage() {
  const { t } = useT();
  return (
    <AuthCard title={t("signup.title")} subtitle={t("signup.hint")}>
      <div className="stack" style={{ gap: 14 }}>
        <div className="panel" style={{ padding: 14 }}>
          <div className="row gap8" style={{ alignItems: "flex-start" }}>
            <Mail size={16} className="muted" style={{ marginTop: 2 }} />
            <div>
              <strong className="small">{t("signup.step1_title")}</strong>
              <p className="muted small" style={{ margin: "4px 0 0" }}>
                {t("signup.step1_body")}
              </p>
            </div>
          </div>
        </div>
        <div className="panel" style={{ padding: 14 }}>
          <strong className="small">{t("signup.step2_title")}</strong>
          <p className="muted small" style={{ margin: "4px 0 0" }}>
            {t("signup.step2_body")}
          </p>
        </div>
        <Link className="btn primary block auth-submit" href="/login">
          <span>{t("auth.sign_in")}</span>
          <ArrowRight size={16} className="flip" />
        </Link>
        <Link className="auth-forgot" href="/forgot" style={{ alignSelf: "center" }}>
          {t("auth.forgot")}
        </Link>
      </div>
    </AuthCard>
  );
}
