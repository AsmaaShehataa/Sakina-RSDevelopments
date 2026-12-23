"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { RegisterInterest } from "@/components/RegisterInterest";
import {
  IconFacebook,
  IconInstagram,
  IconWhatsApp,
  IconYouTube,
} from "@/components/SocialIcons";
import { nav, site, whatsappUrl } from "@/data/site";
import { localeCookie, localePath, switchLocalePath, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";

type Props = {
  lang: Locale;
  labels: {
    nav: Dictionary["nav"];
    header: Dictionary["header"];
    brand: Dictionary["brand"];
  };
  /**
   * overlay = white on dark hero
   * overlay-light = white on dark hero, then cream/black after scroll
   * light = always dark text on cream (for pages that start light, e.g. contact)
   * solid = always dark bar
   */
  variant?: "overlay" | "solid" | "overlay-light" | "light";
};

function MenuToggle({
  open,
  onToggle,
  labels,
  className = "",
}: {
  open: boolean;
  onToggle: () => void;
  labels: Dictionary["header"];
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`flex h-11 w-11 shrink-0 items-center justify-center ${className}`}
      aria-expanded={open}
      aria-controls="off-canvas-menu"
      aria-label={open ? labels.closeMenu : labels.openMenu}
      onClick={onToggle}
    >
      <span className="sr-only">{labels.menu}</span>
      <span className="flex w-6 flex-col gap-1.5">
        <span
          className={`h-px w-full bg-current transition duration-300 ${
            open ? "translate-y-[7px] rotate-45" : ""
          }`}
        />
        <span className={`h-px w-full bg-current transition duration-300 ${open ? "opacity-0" : ""}`} />
        <span
          className={`h-px w-full bg-current transition duration-300 ${
            open ? "-translate-y-[7px] -rotate-45" : ""
          }`}
        />
      </span>
    </button>
  );
}

export function SiteHeader({ lang, labels, variant = "overlay" }: Props) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();
  const otherLang: Locale = lang === "ar" ? "en" : "ar";
  const switchHref = switchLocalePath(pathname, otherLang);
  const lightScroll = variant === "overlay-light";
  const alwaysLight = variant === "light";

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => {
      if (mq.matches) setOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const solid = variant === "solid" || alwaysLight || scrolled;
  const light = !open && (alwaysLight || (lightScroll && solid));

  function rememberLocale() {
    document.cookie = `${localeCookie}=${otherLang}; path=/; max-age=31536000; samesite=lax`;
    setOpen(false);
  }

  const linkClass = light
    ? "whitespace-nowrap type-ui text-ink/70 transition hover:text-ink"
    : "whitespace-nowrap type-ui text-white/75 transition hover:text-white";

  const switcher = (className: string) => (
    <Link
      href={switchHref}
      hrefLang={otherLang}
      lang={otherLang}
      onClick={rememberLocale}
      aria-label={labels.header.switchToLabel}
      className={className}
      transitionTypes={["nav-forward"]}
    >
      {labels.header.switchTo}
    </Link>
  );

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-[background,backdrop-filter,border-color,color] duration-500 ${
          open
            ? "border-b border-transparent bg-transparent text-white"
            : solid
              ? light
                ? "border-b border-ink/10 bg-paper text-ink"
                : "border-b border-white/10 bg-ink text-white"
              : "border-b border-transparent bg-transparent text-white"
        }`}
      >
        <div className="mx-auto flex h-20 w-full min-w-0 items-center gap-2 px-3 md:h-32 md:gap-10 md:px-8 lg:h-32 lg:gap-14 lg:px-[70px]">
          <Link
            href={localePath(lang, "/")}
            className="relative z-50 shrink-0"
            aria-label={labels.brand.homeLabel}
            transitionTypes={["nav-back"]}
            onClick={() => setOpen(false)}
          >
            <Image
              src={light ? site.logoBlack : site.logoWhite}
              alt={labels.brand.logoAlt}
              width={200}
              height={80}
              className="h-11 w-auto max-w-[7.5rem] object-contain md:h-20 md:max-w-none"
              priority
            />
          </Link>

          <nav
            className="hidden flex-1 items-center justify-end gap-5 lg:flex lg:gap-8"
            aria-label={labels.header.mainNav}
          >
            {nav.map((item) => {
              const href = item.external ? item.href : localePath(lang, item.href);
              const active = !item.external && pathname === localePath(lang, item.href);
              const className = `${linkClass} ${active ? (light ? "text-ink underline underline-offset-8" : "text-white underline underline-offset-8") : ""}`;
              return item.external ? (
                <a key={item.key} href={href} className={className} target="_blank" rel="noreferrer">
                  {labels.nav[item.key]}
                </a>
              ) : (
                <Link key={item.key} href={href} className={className} transitionTypes={["nav-forward"]}>
                  {labels.nav[item.key]}
                </Link>
              );
            })}
          </nav>

          <div className="relative z-50 ms-auto flex min-w-0 items-center gap-1.5 md:gap-3 lg:ms-0 lg:shrink-0">
            {/* Saqeefah-style: “سجل اهتمامك” sits on the visual left (ms-auto side in RTL). */}
            <RegisterInterest
              lang={lang}
              tone="header"
              compactLabel={lang === "ar" ? "سجل اهتمامك" : "Register"}
              className="min-w-0 max-w-[11.5rem] truncate sm:max-w-none"
            />
            <div
              className={`hidden items-center gap-3 lg:flex ${light ? "text-ink/70" : "text-white/80"}`}
            >
              <a
                href={site.social.facebook}
                target="_blank"
                rel="noreferrer"
                aria-label="Facebook"
                className={`transition ${light ? "hover:text-ink" : "hover:text-white"}`}
              >
                <IconFacebook className="h-4 w-4" />
              </a>
              <a
                href={site.social.instagram}
                target="_blank"
                rel="noreferrer"
                aria-label="Instagram"
                className={`transition ${light ? "hover:text-ink" : "hover:text-white"}`}
              >
                <IconInstagram className="h-4 w-4" />
              </a>
              <a
                href={whatsappUrl()}
                target="_blank"
                rel="noreferrer"
                aria-label="WhatsApp"
                className={`transition ${light ? "hover:text-ink" : "hover:text-white"}`}
              >
                <IconWhatsApp className="h-4 w-4" />
              </a>
            </div>
            {switcher(
              light
                ? "inline-flex min-h-9 shrink-0 items-center border border-ink/20 px-2.5 type-label text-ink/80 transition hover:border-accent hover:text-accent sm:px-4"
                : "inline-flex min-h-9 shrink-0 items-center border border-white/25 px-2.5 type-label text-white/85 transition hover:border-accent hover:text-accent sm:px-4",
            )}
            <div className={`lg:hidden ${light ? "text-ink" : "text-white"}`}>
              <MenuToggle open={open} onToggle={() => setOpen((v) => !v)} labels={labels.header} />
            </div>
          </div>
        </div>
      </header>

      {/*
        Off-canvas MUST be a sibling of <header>, not a child.
        Header uses backdrop-filter; that traps position:fixed descendants
        and was making the menu look transparent over the hero.
      */}
      <div
        className={`fixed inset-0 z-[200] overflow-hidden lg:hidden ${
          open ? "pointer-events-auto visible" : "pointer-events-none invisible"
        }`}
        aria-hidden={!open}
      >
        <button
          type="button"
          tabIndex={open ? 0 : -1}
          className={`absolute inset-0 bg-black/60 transition-opacity duration-400 ${
            open ? "opacity-100" : "opacity-0"
          }`}
          aria-label={labels.header.closeMenu}
          onClick={() => setOpen(false)}
        />

        <aside
          id="off-canvas-menu"
          role="dialog"
          aria-modal="true"
          aria-label={labels.header.mobileNav}
          className={`absolute inset-y-0 right-0 flex h-full w-[min(92vw,400px)] flex-col bg-[#1a1b1d] text-white transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            open ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div className="flex items-center justify-end px-5 pt-5">
            <MenuToggle open={open} onToggle={() => setOpen((v) => !v)} labels={labels.header} className="text-white" />
          </div>

          <nav
            className="flex flex-1 flex-col justify-center gap-8 px-10"
            aria-label={labels.header.mobileNav}
          >
            {nav.map((item, index) => {
              const href = item.external ? item.href : localePath(lang, item.href);
              const active = !item.external && pathname === localePath(lang, item.href);
              const n = String(index + 1).padStart(2, "0");
              const className = `block text-right transition ${
                active ? "text-white" : "text-white/35 hover:text-white"
              }`;
              const content = (
                <span className="inline-flex flex-row-reverse items-baseline gap-4">
                  <span className="type-caption tracking-[0.22em] text-white/30" dir="ltr">
                    {n}
                  </span>
                  <span className="type-nav-lg leading-none">{labels.nav[item.key]}</span>
                </span>
              );
              return item.external ? (
                <a
                  key={item.key}
                  href={href}
                  className={className}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setOpen(false)}
                >
                  {content}
                </a>
              ) : (
                <Link
                  key={item.key}
                  href={href}
                  className={className}
                  onClick={() => setOpen(false)}
                  transitionTypes={["nav-forward"]}
                >
                  {content}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center justify-end gap-5 px-10 pb-10 text-[#c4a574]">
            <a
              href={site.social.instagram}
              target="_blank"
              rel="noreferrer"
              aria-label="Instagram"
              className="transition hover:text-white"
            >
              <IconInstagram className="h-4 w-4" />
            </a>
            <a
              href={site.social.youtube}
              target="_blank"
              rel="noreferrer"
              aria-label="YouTube"
              className="transition hover:text-white"
            >
              <IconYouTube className="h-4 w-4" />
            </a>
            <a
              href={site.social.facebook}
              target="_blank"
              rel="noreferrer"
              aria-label="Facebook"
              className="transition hover:text-white"
            >
              <IconFacebook className="h-4 w-4" />
            </a>
            <a
              href={whatsappUrl()}
              target="_blank"
              rel="noreferrer"
              aria-label="WhatsApp"
              className="transition hover:text-white"
            >
              <IconWhatsApp className="h-4 w-4" />
            </a>
          </div>
        </aside>
      </div>
    </>
  );
}
