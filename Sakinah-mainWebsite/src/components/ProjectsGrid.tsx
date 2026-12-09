"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { projects, type ProjectTone } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";

type Filter = "all" | ProjectTone;
// Same order as the live site: All / Coming soon / Sold / Available.
const filters: Filter[] = ["all", "soon", "sold", "available"];

export function ProjectsGrid({
  lang,
  labels,
  tone = "dark",
}: {
  lang: Locale;
  labels: {
    status: Dictionary["status"];
    projects: Dictionary["projects"];
    empty: string;
  };
  tone?: "dark" | "light";
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [activeId, setActiveId] = useState<string | null>(null);
  const light = tone === "light";

  const visible = useMemo(() => {
    if (filter === "all") return projects;
    return projects.filter((project) => project.statusTone === filter);
  }, [filter]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
        {filters.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setFilter(item)}
            className={`min-h-9 border-b pb-1 text-sm tracking-wide transition ${
              filter === item
                ? light
                  ? "border-ink text-ink"
                  : "border-white text-white"
                : light
                  ? "border-transparent text-ink/45 hover:text-ink/80"
                  : "border-transparent text-white/45 hover:text-white/80"
            }`}
          >
            {labels.status[item]}
          </button>
        ))}
      </div>

      {/* Spotlight: active/hovered card lightens; siblings stay shady dark. */}
      <div
        className={`projects-spotlight mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4${
          activeId ? " is-spotlighting" : ""
        }`}
        onMouseLeave={() => setActiveId(null)}
      >
        {visible.map((project) => {
          const text = labels.projects[project.id];
          const isActive = activeId === project.id;
          return (
            <Link
              key={project.id}
              href={localePath(lang, `/projects/${project.id}`)}
              className={`project-card group relative block aspect-[4/5] overflow-hidden rounded-[3px] bg-ink${
                isActive ? " is-active" : ""
              }`}
              onMouseEnter={() => setActiveId(project.id)}
              onFocus={() => setActiveId(project.id)}
            >
              <Image
                src={project.image}
                alt={text.title}
                fill
                className="project-card-media object-cover transition duration-700 ease-out group-hover:scale-105"
                sizes="(max-width: 640px) 100vw, (max-width: 1280px) 33vw, 25vw"
              />
              {/* Live Salient: bg-overlay opacity 0.7 → 0 on hover (siblings stay the same) */}
              <div className="project-card-shade absolute inset-0 bg-[rgb(33,34,36)]/70 transition duration-[450ms] ease-[cubic-bezier(0.15,0.75,0.5,1)]" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/70 via-transparent to-transparent opacity-70" />

              <span className="absolute end-4 top-4 z-10 inline-flex rounded-sm border border-white/70 bg-white/10 px-3 py-1 text-xs tracking-wide text-white backdrop-blur-[2px]">
                {labels.status[project.statusTone]}
              </span>

              <div className="absolute inset-x-0 bottom-0 z-10 p-5 md:p-6">
                <h3 className="font-display text-xl text-white md:text-2xl">{text.title}</h3>
                <p className="mt-1 text-sm text-white/70">{text.location}</p>
              </div>
            </Link>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <p className={`mt-16 text-center ${light ? "text-ink/50" : "text-stone"}`}>
          {labels.empty}
        </p>
      ) : null}
    </div>
  );
}
