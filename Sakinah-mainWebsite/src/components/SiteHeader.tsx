"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { nav, site } from "@/data/site";
import { localeCookie, localePath, switchLocalePath, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";

type Props = {
  lang: Locale;
  labels: {
    nav: Dictionary["nav"];
    header: Dictionary["header"];
    brand: Dictionary["brand"];
  };
  variant?: "overlay" | "solid";
};

export function SiteHeader({ lang, labels, variant = "overlay" }: Props) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();
  const otherLang: Locale = lang === "ar" ? "en" : "ar";
  const switchHref = switchLocalePath(pathname, otherLang);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const solid = variant === "solid" || scrolled || open;

  function rememberLocale() {
    document.cookie = `${localeCookie}=${otherLang}; path=/; max-age=31536000; samesite=lax`;
    setOpen(false);
  }

  const switcher = (className: string) => (
    <Link
      href={switchHref}
      hrefLang={otherLang}
      lang={otherLang}
      onClick={rememberLocale}
      aria-label={labels.header.switchToLabel}
      className={className}
    >
      {labels.header.switchTo}
    </Link>
  );

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-[background,backdrop-filter,border-color] duration-500 ${
        solid
          ? "border-b border-white/10 bg-ink/85 backdrop-blur-md"
          : "border-b border-transparent bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5 md:h-24 md:px-8">
        <Link
          href={localePath(lang, "/")}
          className="relative z-50"
          aria-label={labels.brand.homeLabel}
        >
          <Image
            src={site.logoWhite}
            alt={labels.brand.logoAlt}
            width={140}
            height={56}
            className="h-12 w-auto object-contain md:h-14"
            priority
          />
        </Link>

        <nav className="hidden items-center gap-5 md:flex lg:gap-8" aria-label={labels.header.mainNav}>
          {nav.map((item) =>
            item.external ? (
              <a
                key={item.key}
                href={item.href}
                className="whitespace-nowrap text-sm text-white/75 transition hover:text-white"
                target="_blank"
                rel="noreferrer"
              >
                {labels.nav[item.key]}
              </a>
            ) : (
              <Link
                key={item.key}
                href={localePath(lang, item.href)}
                className="whitespace-nowrap text-sm text-white/75 transition hover:text-white"
              >
                {labels.nav[item.key]}
              </Link>
            ),
          )}
        </nav>

        <div className="relative z-50 flex items-center gap-2">
          {switcher(
            "inline-flex min-h-9 items-center border border-white/25 px-4 text-xs text-white/85 transition hover:border-accent hover:text-accent",
          )}
          <button
            type="button"
            className="flex h-11 w-11 items-center justify-center text-white md:hidden"
            aria-expanded={open}
            aria-label={open ? labels.header.closeMenu : labels.header.openMenu}
            onClick={() => setOpen((v) => !v)}
          >
            <span className="sr-only">{labels.header.menu}</span>
            <span className="flex w-6 flex-col gap-1.5">
              <span
                className={`h-px w-full bg-current transition ${open ? "translate-y-[7px] rotate-45" : ""}`}
              />
              <span className={`h-px w-full bg-current transition ${open ? "opacity-0" : ""}`} />
              <span
                className={`h-px w-full bg-current transition ${open ? "-translate-y-[7px] -rotate-45" : ""}`}
              />
            </span>
          </button>
        </div>
      </div>

      <div
        className={`fixed inset-0 z-40 bg-ink/95 transition md:hidden ${
          open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <nav
          className="flex h-full flex-col items-center justify-center gap-8 pt-16"
          aria-label={labels.header.mobileNav}
        >
          {nav.map((item) =>
            item.external ? (
              <a
                key={item.key}
                href={item.href}
                className="font-display text-2xl text-white"
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
              >
                {labels.nav[item.key]}
              </a>
            ) : (
              <Link
                key={item.key}
                href={localePath(lang, item.href)}
                className="font-display text-2xl text-white"
                onClick={() => setOpen(false)}
              >
                {labels.nav[item.key]}
              </Link>
            ),
          )}
        </nav>
      </div>
    </header>
  );
}
