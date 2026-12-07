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

const toneClass = {
  soon: "status-soon",
  available: "status-available",
  sold: "status-sold",
} as const;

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
  const light = tone === "light";

  const visible = useMemo(() => {
    if (filter === "all") return projects;
    return projects.filter((project) => project.statusTone === filter);
  }, [filter]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {filters.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setFilter(item)}
            className={`min-h-10 border px-5 text-sm transition ${
              filter === item
                ? "border-accent bg-accent/10 text-accent"
                : light
                  ? "border-ink/15 text-ink/60 hover:border-ink/40 hover:text-ink"
                  : "border-white/15 text-white/70 hover:border-white/40 hover:text-white"
            }`}
          >
            {labels.status[item]}
          </button>
        ))}
      </div>

      <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {visible.map((project) => {
          const text = labels.projects[project.id];
          return (
            <Link
              key={project.id}
              href={localePath(lang, `/projects/${project.id}`)}
              className="group relative block aspect-[4/5] overflow-hidden bg-ink"
            >
              <Image
                src={project.image}
                alt={text.title}
                fill
                className="object-cover transition duration-700 group-hover:scale-105"
                sizes="(max-width: 640px) 100vw, (max-width: 1280px) 33vw, 25vw"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/25 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-5 md:p-6">
                <span
                  className={`inline-flex border px-3 py-1 text-xs tracking-wide ${toneClass[project.statusTone]}`}
                >
                  {labels.status[project.statusTone]}
                </span>
                <h3 className="mt-3 font-display text-xl text-white md:text-2xl">{text.title}</h3>
                <p className="mt-1 text-sm text-white/65">{text.location}</p>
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
