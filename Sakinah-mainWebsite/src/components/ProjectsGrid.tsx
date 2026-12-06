"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { projects, type ProjectStatus } from "@/data/site";

const filters: Array<"الكل" | ProjectStatus> = ["الكل", "متاح", "قريباً", "مباع"];

const toneClass = {
  soon: "status-soon",
  available: "status-available",
  sold: "status-sold",
} as const;

export function ProjectsGrid() {
  const [filter, setFilter] = useState<(typeof filters)[number]>("الكل");

  const visible = useMemo(() => {
    if (filter === "الكل") return projects;
    return projects.filter((project) => project.status === filter);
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
                : "border-white/15 text-white/70 hover:border-white/40 hover:text-white"
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((project) => (
          <Link
            key={project.title}
            href={project.href}
            className="group relative block aspect-[4/3] overflow-hidden bg-ink"
          >
            <Image
              src={project.image}
              alt={project.title}
              fill
              className="object-cover transition duration-700 group-hover:scale-105"
              sizes="(max-width: 768px) 100vw, 33vw"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 md:p-6">
              <span
                className={`inline-flex border px-3 py-1 text-xs tracking-wide ${toneClass[project.statusTone]}`}
              >
                {project.status}
              </span>
              <h3 className="mt-3 font-display text-xl text-white md:text-2xl">{project.title}</h3>
              <p className="mt-1 text-sm text-white/65">{project.location}</p>
            </div>
          </Link>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="mt-16 text-center text-stone">لا توجد مشروعات ضمن هذا التصنيف حالياً.</p>
      ) : null}
    </div>
  );
}
