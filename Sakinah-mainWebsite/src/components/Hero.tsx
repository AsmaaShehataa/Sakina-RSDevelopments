import Image from "next/image";
import Link from "next/link";
import { site } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

export function Hero({ lang }: { lang: Locale }) {
  const dict = getDictionary(lang);

  return (
    <section className="relative flex min-h-[100svh] items-center justify-center overflow-hidden">
      <div className="absolute inset-0 animate-veil">
        <Image
          src={site.heroImage}
          alt=""
          fill
          priority
          className="object-cover object-center scale-105"
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/55 via-ink/50 to-ink" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(12,13,15,0.55)_70%)]" />
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-col items-center px-6 pb-24 pt-28 text-center">
        <p className="animate-rise font-display text-sm tracking-[0.35em] text-accent md:text-base">
          {dict.brand.eyebrow}
        </p>
        {/* Live sakinah.com.eg hero uses Frutiger LT Arabic Regular (400), not Bold/Black */}
        <h1 className="animate-rise-delay mt-6 font-display text-5xl font-normal leading-[1.2] text-white sm:text-6xl md:text-8xl">
          {dict.hero.title}
        </h1>
        <p className="animate-rise-delay-2 mt-8 max-w-2xl text-base font-normal leading-8 text-white/75 md:text-lg">
          {dict.hero.subtitle}
        </p>
        <div className="animate-rise-delay-2 mt-10 flex flex-wrap items-center justify-center gap-4">
          <Link
            href={localePath(lang, "/about")}
            className="font-ui inline-flex min-h-12 items-center justify-center border border-white/35 bg-white/5 px-8 text-sm text-white backdrop-blur-sm transition hover:border-white hover:bg-white hover:text-ink"
          >
            {dict.hero.ctaAbout}
          </Link>
          <Link
            href={localePath(lang, "/projects")}
            className="font-ui inline-flex min-h-12 items-center justify-center px-6 text-sm text-white/80 underline-offset-8 transition hover:text-white hover:underline"
          >
            {dict.hero.ctaProjects}
          </Link>
        </div>
      </div>

      <a
        href="#intro"
        className="animate-scroll absolute bottom-8 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2 text-white/60"
        aria-label={dict.hero.scrollDown}
      >
        <span className="flex h-9 w-5 items-start justify-center rounded-full border border-white/35 p-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-white/80" />
        </span>
      </a>
    </section>
  );
}
