import Image from "next/image";
import Link from "next/link";
import { nav, site } from "@/data/site";

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-ink-soft px-6 py-16">
      <div className="mx-auto grid max-w-7xl gap-12 md:grid-cols-[1.2fr_1fr_1fr]">
        <div>
          <Image
            src={site.logoWhite}
            alt="سكينة | SAKINAH"
            width={130}
            height={52}
            className="h-12 w-auto object-contain"
          />
          <p className="mt-6 max-w-sm text-sm leading-7 text-stone">
            سكينة للتطوير العقاري … Sakinah Developments
          </p>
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
            <a href={site.social.whatsapp} target="_blank" rel="noreferrer" className="hover:text-white">
              WhatsApp
            </a>
          </div>
        </div>

        <div>
          <p className="text-xs tracking-[0.2em] text-white/40">خريطة الموقع</p>
          <ul className="mt-5 space-y-3 text-sm">
            {nav.map((item) => (
              <li key={item.href}>
                {item.external ? (
                  <a href={item.href} className="text-stone transition hover:text-white" target="_blank" rel="noreferrer">
                    {item.label}
                  </a>
                ) : (
                  <Link href={item.href} className="text-stone transition hover:text-white">
                    {item.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-xs tracking-[0.2em] text-white/40">تواصل</p>
          <ul className="mt-5 space-y-3 text-sm text-stone">
            <li>{site.address}</li>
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
              <Link href="/privacy-policy" className="hover:text-white">
                سياسة الخصوصية
              </Link>
              {" · "}
              <Link href="/terms-and-conditions" className="hover:text-white">
                الشروط والأحكام
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <p className="mx-auto mt-14 max-w-7xl border-t border-white/10 pt-8 text-center text-xs text-white/35">
        © سكينة للتطوير العقاري 2026. جميع الحقوق محفوظة
      </p>
    </footer>
  );
}
