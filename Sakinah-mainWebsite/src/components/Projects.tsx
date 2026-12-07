import Image from "next/image";
import Link from "next/link";
import { projects } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

const toneClass = {
  soon: "status-soon",
  available: "status-available",
  sold: "status-sold",
} as const;

export function Projects({ lang }: { lang: Locale }) {
  const dict = getDictionary(lang);

  return (
    <section id="projects" className="bg-ink-soft px-6 py-24 md:py-32">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-display text-sm tracking-[0.28em] text-accent">
            {dict.projectsSection.eyebrow}
          </p>
          <div className="section-rule mt-5" />
          <h2 className="mt-8 font-display text-3xl text-white md:text-5xl">
            {dict.projectsSection.heading}
          </h2>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => {
            const text = dict.projects[project.id];
            return (
              <Link
                key={project.id}
                href={localePath(lang, `/projects/${project.id}`)}
                className="group relative block aspect-[4/3] overflow-hidden bg-ink"
              >
                <Image
                  src={project.image}
                  alt={text.title}
                  fill
                  className="object-cover transition duration-700 group-hover:scale-105"
                  sizes="(max-width: 768px) 100vw, 33vw"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/20 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5 md:p-6">
                  <span
                    className={`inline-flex border px-3 py-1 text-xs tracking-wide ${toneClass[project.statusTone]}`}
                  >
                    {dict.status[project.statusTone]}
                  </span>
                  <h3 className="mt-3 font-display text-xl text-white md:text-2xl">{text.title}</h3>
                  <p className="mt-1 text-sm text-white/65">{text.location}</p>
                </div>
              </Link>
            );
          })}
        </div>

        <div className="mt-14 text-center">
          <Link
            href={localePath(lang, "/projects")}
            className="inline-flex min-h-12 items-center justify-center border border-white/25 px-8 text-sm text-white transition hover:border-accent hover:text-accent"
          >
            {dict.projectsSection.viewAll}
          </Link>
        </div>
      </div>
    </section>
  );
}
