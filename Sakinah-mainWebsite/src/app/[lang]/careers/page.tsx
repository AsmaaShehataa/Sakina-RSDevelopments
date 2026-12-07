import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { CareersForm } from "@/components/CareersForm";
import { CareersPillars } from "@/components/CareersPillars";
import { Contact } from "@/components/Contact";
import { ImageHero } from "@/components/ImageHero";
import { PageShell } from "@/components/PageShell";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { pageMetadata } from "@/i18n/metadata";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/careers">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = getDictionary(lang);
  return pageMetadata(lang, "/careers", {
    title: dict.pages.careers.title,
    description: dict.careers.body,
  });
}

export default async function CareersPage({ params }: PageProps<"/[lang]/careers">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const page = dict.pages.careers;
  const { careers } = dict;

  return (
    <PageShell lang={lang} headerVariant="overlay-light" mainClassName="bg-paper text-ink">
      <ImageHero image="/images/careers/hero.jpg" className="min-h-[55vh] py-28 md:py-36">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="font-display text-5xl text-white md:text-7xl">{page.heading}</h1>
          <div className="section-rule mt-6" />
          <p className="mt-6 text-base text-white/85 md:text-lg">{page.tagline}</p>
        </div>
      </ImageHero>

      <section className="bg-paper px-6 py-20 md:py-28">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-3xl text-center md:text-start">
            <p className="font-display text-sm tracking-[0.2em] text-accent">
              <span aria-hidden="true">━━ </span>
              {page.workEyebrow}
            </p>
            <p className="mt-8 text-base leading-8 text-ink/75 md:text-lg">{careers.body}</p>
          </div>

          <CareersPillars pillars={careers.pillars} />
        </div>
      </section>

      <section className="relative isolate overflow-hidden px-6 py-20 md:py-28">
        <Image
          src="/images/careers/apply.jpg"
          alt=""
          fill
          className="-z-20 object-cover"
          sizes="100vw"
        />
        <div className="absolute inset-0 -z-10 bg-ink/75" />
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="font-display text-3xl text-white md:text-5xl">{page.applyHeading}</h2>
          <p className="mt-5 text-base text-white/75">{page.applyBody}</p>
          <CareersForm lang={lang} labels={page} />
        </div>
      </section>

      <Contact lang={lang} labels={dict.contact} />
    </PageShell>
  );
}
