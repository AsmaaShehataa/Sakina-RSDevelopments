import Image from "next/image";
import Link from "next/link";
import { FooterMarquee } from "@/components/FooterMarquee";
import { FooterNewsletter } from "@/components/FooterNewsletter";
import {
  IconFacebook,
  IconInstagram,
  IconLinkedIn,
  IconWhatsApp,
  IconYouTube,
} from "@/components/SocialIcons";
import { nav, site } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { getSiteSettings } from "@/lib/strapi";

/**
 * Footer — Sakinah contact identity, company profile download, and newsletter signup.
 */
export async function SiteFooter({ lang }: { lang: Locale }) {
  const dict = getDictionary(lang);
  const settings = await getSiteSettings(lang);

  const socials = [
    { href: settings.social.whatsapp, label: "WhatsApp", Icon: IconWhatsApp },
    { href: settings.social.facebook, label: "Facebook", Icon: IconFacebook },
    { href: settings.social.instagram, label: "Instagram", Icon: IconInstagram },
    { href: settings.social.linkedin, label: "LinkedIn", Icon: IconLinkedIn },
    { href: settings.social.youtube, label: "YouTube", Icon: IconYouTube },
  ] as const;

  const labelClass = "type-label text-white/55";
  const valueClass = "mt-2 type-body text-white";
  const linkClass = "type-body text-white transition hover:text-accent";
  const headingClass = "type-h4 text-white";

  return (
    <footer className="bg-[#212224] text-white">
      <FooterMarquee text={settings.footerText || dict.footer.about} />

      <div className="mx-auto max-w-7xl px-6 py-14 md:px-10 md:py-16">
        <div className="mb-10 flex justify-start" dir="ltr">
          <a
            href={site.companyProfile}
            download="Sakinah Developments - Company Profile 2025.pdf"
            className="inline-flex min-h-11 items-center justify-center border border-white bg-white px-6 type-ui text-ink transition hover:bg-accent hover:text-white"
          >
            {dict.footer.downloadProfile}
          </a>
        </div>
        <div dir="ltr" className="grid items-start gap-12 lg:grid-cols-2 lg:gap-0">
          <div className="space-y-8 text-start lg:pe-12" dir="rtl">
            <div>
              <p className={labelClass}>{dict.contact.labels.headquarters}</p>
              <p className={valueClass}>
                {settings.address || dict.contact.address}.{" "}
                <span aria-hidden="true" className="text-white">
                  📍
                </span>
              </p>
            </div>
            <div>
              <p className={labelClass}>{dict.contact.labels.hours}</p>
              <p className={valueClass}>{settings.hoursHq || dict.contact.hours}.</p>
            </div>
            <div>
              <p className={labelClass}>{dict.contact.labels.phone}</p>
              <a
                href={settings.phoneHref}
                className={`${valueClass} inline-block transition hover:text-accent`}
                dir="ltr"
              >
                {settings.phone}
              </a>
            </div>
            <div>
              <p className={labelClass}>{dict.contact.labels.email}</p>
              <a
                href={`mailto:${settings.email}`}
                className={`${valueClass} inline-block transition hover:text-accent`}
                dir="ltr"
              >
                {settings.email}
              </a>
            </div>
            <FooterNewsletter labels={dict.footer} />
          </div>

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
            </div>

            <div className="pt-0.5">
              <Image
                src={site.logoWhite}
                alt=""
                width={200}
                height={80}
                className="h-12 w-auto object-contain md:h-[3.25rem]"
              />
            </div>
          </div>
        </div>

        <div className="mt-14 flex flex-col items-center justify-between gap-8 border-t border-white/15 pt-8 md:flex-row">
          <p className="type-caption text-white/50">{dict.footer.copyright}</p>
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
