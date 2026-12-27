import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { CareersForm } from "@/components/CareersForm";
import { CareersPillars } from "@/components/CareersPillars";
import { Reveal } from "@/components/Reveal";
import { BlurFade } from "@/components/ui/blur-fade";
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
          <h1 className="animate-rise type-h1 text-white">{page.heading}</h1>
          <div className="animate-rise-delay section-rule mt-6" />
          <p className="animate-rise-delay-2 mt-6 type-lead text-white/85">{page.tagline}</p>
        </div>
      </ImageHero>

      <section className="bg-paper px-6 py-20 md:py-28">
        <div className="mx-auto max-w-7xl">
          <Reveal className="mx-auto max-w-3xl text-center md:text-start">
            <p className="type-eyebrow text-accent">
              <span aria-hidden="true">━━ </span>
              {page.workEyebrow}
            </p>
            <p className="mt-8 type-body-lg text-ink/75">{careers.body}</p>
          </Reveal>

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
          <BlurFade inView direction="up" duration={0.55} blur="8px" offset={8}>
            <h2 className="type-h2 text-white">{page.applyHeading}</h2>
          </BlurFade>
          <p className="mt-5 type-body text-white/75">{page.applyBody}</p>
          <CareersForm lang={lang} labels={page} />
        </div>
      </section>

      <Contact lang={lang} labels={dict.contact} />
    </PageShell>
  );
}
