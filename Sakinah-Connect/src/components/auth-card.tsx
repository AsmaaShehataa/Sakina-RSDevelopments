"use client";
import type { ReactNode } from "react";
import Image from "next/image";
import { ChevronDown, Globe, Lock } from "lucide-react";
import { Menu } from "./ui";
import { useT } from "@/lib/client/i18n";

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  const { t, lang, setLang } = useT();
  return (
    <div className="auth-page">
      <section className="auth-form-pane">
        <div className="auth-form-top">
          <Menu
            label={t("language.label")}
            items={[
              { key: "en", label: "English", checked: lang === "en", onSelect: () => setLang("en") },
              { key: "ar", label: "العربية", checked: lang === "ar", onSelect: () => setLang("ar") },
            ]}
            trigger={
              <span className="lang-btn auth-lang">
                <Globe size={16} />
                <span>{lang.toUpperCase()}</span>
                <ChevronDown size={14} />
              </span>
            }
          />
        </div>

        <div className="auth-form-body">
          <div className="auth-form-brand">
            <span className="auth-logo" aria-hidden>
              S
            </span>
            <span className="auth-brand-text">Sakinah Connect</span>
          </div>
          <h1>{title}</h1>
          {subtitle && <p className="auth-form-hint">{subtitle}</p>}
          {children}
          {footer}
        </div>

        <div className="auth-form-bottom">
          <div className="auth-invite-badge">
            <Lock size={12} />
            <span>{t("auth.no_signup")}</span>
          </div>
        </div>
      </section>

      <aside className="auth-brand-pane">
        <div className="auth-brand-grid" />
        <div className="auth-brand-glow auth-brand-glow--tr" />
        <div className="auth-brand-glow auth-brand-glow--bl" />

        <div className="auth-brand-top">
          <span className="auth-logo auth-logo--on-dark" aria-hidden>
            S
          </span>
          <span className="auth-brand-name">Sakinah Connect</span>
        </div>

        <div className="auth-brand-mid">
          <div className="auth-hero-frame">
            <Image src="/login-hero.png" alt="" fill sizes="50vw" className="auth-hero-img" priority />
          </div>
        </div>

        <div className="auth-brand-copy">
          <h2 className="auth-brand-slogan">{t("brand.hero_slogan")}</h2>
          <p className="auth-brand-support">{t("brand.hero_support")}</p>
        </div>
      </aside>
    </div>
  );
}
