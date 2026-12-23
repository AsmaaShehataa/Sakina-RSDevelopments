import { IconWhatsApp } from "@/components/SocialIcons";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { getSiteSettings } from "@/lib/strapi";

function IconPhone({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1.1-.2 1.2.4 2.5.6 3.8.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.6.6 3.8.1.4 0 .8-.3 1.1L6.6 10.8z" />
    </svg>
  );
}

/**
 * Saqeefah-style fixed WhatsApp + Call buttons (bottom-left, always visible).
 */
export async function FloatingContact({ lang }: { lang: Locale }) {
  const labels = getDictionary(lang).floatingContact;
  const settings = await getSiteSettings(lang);

  return (
    <div
      className="pointer-events-none fixed bottom-5 left-4 z-[90] flex flex-col gap-3 md:bottom-8 md:left-6"
      aria-label={labels.group}
    >
      <a
        href={settings.social.whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={labels.whatsapp}
        className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_4px_14px_rgb(0_0_0_/_28%)] transition hover:scale-105 hover:brightness-110 md:h-14 md:w-14"
      >
        <IconWhatsApp className="h-6 w-6 md:h-7 md:w-7" />
      </a>
      <a
        href={settings.phoneHref}
        aria-label={labels.call}
        className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#3a3a3a] text-white shadow-[0_4px_14px_rgb(0_0_0_/_28%)] transition hover:scale-105 hover:bg-ink md:h-14 md:w-14"
      >
        <IconPhone className="h-5 w-5 md:h-6 md:w-6" />
      </a>
    </div>
  );
}
