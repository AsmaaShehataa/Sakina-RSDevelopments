import Image from "next/image";
import Link from "next/link";
import { nav, site, whatsappUrl } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

/** Matches the live sakinah.com.eg footer block used under contact / projects / careers. */
export function SiteFooter({ lang }: { lang: Locale }) {
  const dict = getDictionary(lang);
  const marquee = Array.from({ length: 8 }, () => dict.footer.about);

  return (
    <footer className="bg-ink text-white">
      {/* Scrolling brand strip — duplicated for a seamless loop */}
      <div className="overflow-hidden border-b border-white/10 py-5">
        <div className="footer-marquee flex w-max gap-10 whitespace-nowrap text-sm tracking-[0.2em] text-white/35">
          {[...marquee, ...marquee].map((text, i) => (
            <span key={i} className="inline-flex items-center gap-10">
              {text}
              <span aria-hidden className="text-white/20">
                ·
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 py-14 md:py-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div>
            <p className="text-xs tracking-[0.2em] text-white/40">{dict.contact.labels.headquarters}</p>
            <p className="mt-3 text-sm leading-7 text-white">⚲ {dict.contact.address}.</p>
          </div>
          <div>
            <p className="text-xs tracking-[0.2em] text-white/40">{dict.contact.labels.hours}</p>
            <p className="mt-3 text-sm leading-7 text-white">{dict.contact.hours}.</p>
          </div>
          <div>
            <p className="text-xs tracking-[0.2em] text-white/40">{dict.contact.labels.phone}</p>
            <a
              href={site.phoneHref}
              className="mt-3 block text-sm text-white transition hover:text-accent"
              dir="ltr"
            >
              {site.phone}
            </a>
          </div>
          <div>
            <p className="text-xs tracking-[0.2em] text-white/40">{dict.contact.labels.email}</p>
            <a
              href={`mailto:${site.email}`}
              className="mt-3 block text-sm text-white transition hover:text-accent"
              dir="ltr"
            >
              {site.email}
            </a>
          </div>
          <div>
            <p className="text-xs tracking-[0.2em] text-white/40">{dict.footer.laws}</p>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link
                  href={localePath(lang, "/privacy-policy")}
                  className="text-white transition hover:text-accent"
                >
                  {dict.footer.privacy}
                </Link>
              </li>
              <li>
                <Link
                  href={localePath(lang, "/terms-and-conditions")}
                  className="text-white transition hover:text-accent"
                >
                  {dict.footer.terms}
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-xs tracking-[0.2em] text-white/40">{dict.footer.sitemap}</p>
            <ul className="mt-3 space-y-2 text-sm">
              {nav
                .filter((item) => !item.external)
                .map((item) => (
                  <li key={item.key}>
                    <Link
                      href={localePath(lang, item.href)}
                      className="text-white transition hover:text-accent"
                    >
                      {dict.nav[item.key]}
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-8 border-t border-white/10 pt-10 md:flex-row">
          <Link
            href={localePath(lang, "/careers")}
            className="font-display text-lg text-white transition hover:text-accent md:text-xl"
          >
            {dict.footer.joinUs}
          </Link>

          <div className="flex flex-col items-center gap-5 md:items-end">
            <Image
              src={site.logoWhite}
              alt={dict.brand.logoAlt}
              width={140}
              height={56}
              className="h-12 w-auto object-contain"
            />
            <div className="flex items-center gap-4 text-xs tracking-wide text-white/60">
              <a href={whatsappUrl()} target="_blank" rel="noreferrer" className="hover:text-white">
                WhatsApp
              </a>
              <a
                href={site.social.facebook}
                target="_blank"
                rel="noreferrer"
                className="hover:text-white"
              >
                Facebook
              </a>
              <a
                href={site.social.instagram}
                target="_blank"
                rel="noreferrer"
                className="hover:text-white"
              >
                Instagram
              </a>
              <a
                href={site.social.youtube}
                target="_blank"
                rel="noreferrer"
                className="hover:text-white"
              >
                YouTube
              </a>
            </div>
          </div>
        </div>

        <p className="mt-10 text-center text-xs text-white/35">{dict.footer.copyright}</p>
      </div>
    </footer>
  );
}
