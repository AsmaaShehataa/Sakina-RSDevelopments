import Image from "next/image";
import Link from "next/link";
import {
  IconFacebook,
  IconInstagram,
  IconLinkedIn,
  IconWhatsApp,
  IconYouTube,
} from "@/components/SocialIcons";
import { nav, site, whatsappUrl } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

/**
 * Live Global Section footer:
 * LEFT  — HQ, hours, phone | email
 * | divider |
 * RIGHT — القوانين | خريطة الموقع (+ إنضم لنا) | logo
 * Bottom — socials WA→YT + copyright
 */
export function SiteFooter({ lang }: { lang: Locale }) {
  const dict = getDictionary(lang);
  const marquee = Array.from({ length: 8 }, () => dict.footer.about);

  const socials = [
    { href: whatsappUrl(), label: "WhatsApp", Icon: IconWhatsApp },
    { href: site.social.facebook, label: "Facebook", Icon: IconFacebook },
    { href: site.social.instagram, label: "Instagram", Icon: IconInstagram },
    { href: site.social.linkedin, label: "LinkedIn", Icon: IconLinkedIn },
    { href: site.social.youtube, label: "YouTube", Icon: IconYouTube },
  ] as const;

  const labelClass = "text-[13px] font-medium text-white/55";
  const valueClass = "mt-2 text-[15px] leading-7 text-white";
  const linkClass = "text-[15px] text-white transition hover:text-accent";
  const headingClass = "text-[15px] font-semibold text-white";

  return (
    <footer className="bg-[#212224] text-white">
      <div className="overflow-hidden border-b border-white/10 py-4 md:py-5">
        <div className="footer-marquee flex w-max items-center gap-[1.4em] whitespace-nowrap text-[clamp(1rem,2vw,1.75rem)] font-medium leading-none tracking-wide text-white">
          {[...marquee, ...marquee].map((text, i) => (
            <span key={i} className="inline-flex items-center gap-[1.4em] text-white">
              {text}
              <span aria-hidden="true" className="text-white">
                …
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 py-14 md:px-10 md:py-16">
        {/* LTR shell: contact left, nav+logo right (matches live screenshot) */}
        <div dir="ltr" className="grid items-start gap-12 lg:grid-cols-2 lg:gap-0">
          {/* LEFT: contact */}
          <div className="space-y-8 text-start lg:border-e lg:border-white/20 lg:pe-12" dir="rtl">
            <div>
              <p className={labelClass}>{dict.contact.labels.headquarters}</p>
              <p className={valueClass}>
                {dict.contact.address}.{" "}
                <span aria-hidden="true" className="text-white">
                  📍
                </span>
              </p>
            </div>
            <div>
              <p className={labelClass}>{dict.contact.labels.hours}</p>
              <p className={valueClass}>{dict.contact.hours}.</p>
            </div>
            {/* phone then email — stacked, label + value inline */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className={labelClass}>{dict.contact.labels.phone}</span>
                <a
                  href={site.phoneHref}
                  className="text-[15px] text-white transition hover:text-accent"
                  dir="ltr"
                >
                  {site.phone}
                </a>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className={labelClass}>{dict.contact.labels.email}</span>
                <a
                  href={`mailto:${site.email}`}
                  className="text-[15px] text-white transition hover:text-accent"
                  dir="ltr"
                >
                  {site.email}
                </a>
              </div>
            </div>
          </div>

          {/* RIGHT: laws | sitemap | logo — same row as live */}
          <div
            className="grid grid-cols-[1fr_1fr_auto] items-start gap-8 lg:gap-10 lg:ps-12"
            dir="ltr"
          >
            <div className="text-start" dir="rtl">
              <p className={headingClass}>{dict.footer.laws}</p>
              <ul className="mt-4 space-y-2.5">
                <li>
                  <Link href={localePath(lang, "/privacy-policy")} className={linkClass}>
                    {dict.footer.privacy}
                  </Link>
                </li>
                <li>
                  <Link href={localePath(lang, "/terms-and-conditions")} className={linkClass}>
                    {dict.footer.terms}
                  </Link>
                </li>
              </ul>
            </div>

            <div className="text-start" dir="rtl">
              <p className={headingClass}>{dict.footer.sitemap}</p>
              <ul className="mt-4 space-y-2.5">
                {nav
                  .filter((item) => !item.external)
                  .map((item) => (
                    <li key={item.key}>
                      <Link href={localePath(lang, item.href)} className={linkClass}>
                        {dict.nav[item.key]}
                      </Link>
                    </li>
                  ))}
              </ul>
              <Link
                href={localePath(lang, "/careers")}
                className="mt-2.5 inline-block text-[15px] text-white transition hover:text-accent"
              >
                {dict.footer.joinUs}
              </Link>
            </div>

            <div className="pt-0.5">
              <Image
                src={site.logoWhite}
                alt={dict.brand.logoAlt}
                width={200}
                height={80}
                className="h-12 w-auto object-contain md:h-[3.25rem]"
              />
            </div>
          </div>
        </div>

        <div className="mt-14 flex flex-col items-center justify-between gap-8 border-t border-white/15 pt-8 md:flex-row">
          <p className="text-xs text-white/50">{dict.footer.copyright}</p>
          <div dir="ltr" className="flex flex-wrap items-center justify-center gap-5 md:gap-7">
            {socials.map(({ href, label, Icon }) => (
              <a
                key={label}
                href={href}
                target="_blank"
                rel="noreferrer"
                aria-label={label}
                className="text-white transition hover:text-accent"
              >
                <Icon className="h-7 w-7 md:h-8 md:w-8" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
