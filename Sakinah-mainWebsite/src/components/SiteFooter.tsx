import Image from "next/image";
import Link from "next/link";
import { nav, site, whatsappUrl } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export function SiteFooter({ lang }: { lang: Locale }) {
  const dict = getDictionary(lang);

  return (
    <footer className="border-t border-white/10 bg-ink-soft px-6 py-16">
      <div className="mx-auto grid max-w-7xl gap-12 md:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <Image
            src={site.logoWhite}
            alt={dict.brand.logoAlt}
            width={130}
            height={52}
            className="h-12 w-auto object-contain"
          />
          <p className="mt-6 max-w-sm text-sm leading-7 text-stone">{dict.footer.about}</p>
          <div className="mt-6 flex gap-4 text-sm text-white/60">
            <a href={site.social.facebook} target="_blank" rel="noreferrer" className="hover:text-white">
              Facebook
            </a>
            <a href={site.social.instagram} target="_blank" rel="noreferrer" className="hover:text-white">
              Instagram
            </a>
            <a href={site.social.youtube} target="_blank" rel="noreferrer" className="hover:text-white">
              YouTube
            </a>
            <a href={whatsappUrl()} target="_blank" rel="noreferrer" className="hover:text-white">
              WhatsApp
            </a>
          </div>
        </div>

        <div>
          <p className="text-xs tracking-[0.2em] text-white/40">{dict.footer.sitemap}</p>
          <ul className="mt-5 space-y-3 text-sm">
            {nav.map((item) => (
              <li key={item.key}>
                {item.external ? (
                  <a href={item.href} className="text-stone transition hover:text-white" target="_blank" rel="noreferrer">
                    {dict.nav[item.key]}
                  </a>
                ) : (
                  <Link href={localePath(lang, item.href)} className="text-stone transition hover:text-white">
                    {dict.nav[item.key]}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-xs tracking-[0.2em] text-white/40">{dict.footer.contact}</p>
          <ul className="mt-5 space-y-3 text-sm text-stone">
            <li>{dict.contact.address}</li>
            <li>
              <a href={site.phoneHref} className="hover:text-white" dir="ltr">
                {site.phone}
              </a>
            </li>
            <li>
              <a href={`mailto:${site.email}`} className="hover:text-white" dir="ltr">
                {site.email}
              </a>
            </li>
            <li className="pt-2">
              <Link href={localePath(lang, "/privacy-policy")} className="hover:text-white">
                {dict.footer.privacy}
              </Link>
              {" · "}
              <Link href={localePath(lang, "/terms-and-conditions")} className="hover:text-white">
                {dict.footer.terms}
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <p className="mx-auto mt-14 max-w-7xl border-t border-white/10 pt-8 text-center text-xs text-white/35">
        {dict.footer.copyright}
      </p>
    </footer>
  );
}
