import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Inter, Plus_Jakarta_Sans, Tajawal } from "next/font/google";
import { FloatingContact } from "@/components/FloatingContact";
import { SkipLink } from "@/components/SkipLink";
import { dirOf, hasLocale, locales } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import "../globals.css";

/** English — body / UI / H2–H4 (Inter). */
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

/** English — large display / H1 only (Plus Jakarta Sans Bold). */
const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["700"],
});

/**
 * Arabic — body / UI / H2–H4 (Tajawal). Display / H1 use the self-hosted
 * Frutiger LT Arabic declared in globals.css.
 */
const tajawal = Tajawal({
  variable: "--font-tajawal",
  subsets: ["arabic", "latin"],
  weight: ["300", "400", "500", "700", "800"],
});

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = getDictionary(lang);
  return {
    title: {
      default: dict.meta.title,
      template: `%s | ${dict.meta.titleSuffix}`,
    },
    description: dict.meta.description,
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://home.sakinahegypt.com"),
    openGraph: { locale: dict.meta.ogLocale, siteName: dict.meta.titleSuffix },
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);

  return (
    <html
      lang={lang}
      dir={dirOf(lang)}
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${plusJakarta.variable} ${tajawal.variable} h-full antialiased`}
    >
      {/* Browser extensions (e.g. Grammarly) inject attributes into <body> before hydration. */}
      <body suppressHydrationWarning className="min-h-full font-body text-mist">
        <SkipLink label={dict.header.skipToContent} />
        {children}
        <FloatingContact lang={lang} />
      </body>
    </html>
  );
}
