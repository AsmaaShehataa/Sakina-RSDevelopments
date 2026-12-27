"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LayerGroup, Map as LeafletMap } from "leaflet";
import { Reveal } from "@/components/Reveal";
import { BlurFade } from "@/components/ui/blur-fade";
import { projects, type ProjectTone } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import type { CmsProject } from "@/lib/strapi";

/** Status order matches Saqeefah map filters (Available / Soon / Sold). */
const STATUS_FILTERS: ProjectTone[] = ["available", "soon", "sold"];

/** Saqeefah map legend colors. */
const TONE_COLOR: Record<ProjectTone, string> = {
  available: "#8CC63F",
  soon: "#F7941D",
  sold: "#808285",
};

type MapProject = {
  id: string;
  title: string;
  location: string;
  statusTone: ProjectTone;
  coords: { lat: number; lng: number };
  mapsUrl?: string;
};

function mapsLink(project: MapProject) {
  if (project.mapsUrl) return project.mapsUrl;
  const { lat, lng } = project.coords;
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

/**
 * Home projects map — Leaflet/OSM pins with status filters (Saqeefah-style).
 * No Google Maps API key required.
 */
export function ProjectsMap({ lang, items }: { lang: Locale; items?: CmsProject[] }) {
  const dict = getDictionary(lang);
  const [activeTones, setActiveTones] = useState<Set<ProjectTone>>(
    () => new Set(STATUS_FILTERS),
  );
  const [ready, setReady] = useState(false);
  const [touchLayout, setTouchLayout] = useState(false);
  /** On a phone the map stays still so the page can scroll. A tap turns panning on. */
  const [mapActive, setMapActive] = useState(false);
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);

  const source: MapProject[] = useMemo(
    () =>
      items ??
      projects.map((p) => ({
        id: p.id,
        title: dict.projects[p.id].title,
        location: dict.projects[p.id].location,
        statusTone: p.statusTone,
        coords: p.coords,
        mapsUrl: p.mapsUrl,
      })),
    [items, dict.projects],
  );

  const visible = useMemo(() => {
    return source
      .map((p, index) => ({ project: p, index }))
      .filter(({ project }) => activeTones.has(project.statusTone));
  }, [activeTones, source]);

  const toggleTone = (tone: ProjectTone) => {
    setActiveTones((prev) => {
      const next = new Set(prev);
      if (next.has(tone)) next.delete(tone);
      else next.add(tone);
      return next;
    });
  };

  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse), (max-width: 768px)");
    const update = () => setTouchLayout(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const L = await import("leaflet");
      await import("leaflet/dist/leaflet.css");
      if (cancelled || !mapElRef.current || mapRef.current) return;

      leafletRef.current = L;
      const touch = window.matchMedia("(pointer: coarse), (max-width: 768px)").matches;
      const map = L.map(mapElRef.current, {
        scrollWheelZoom: false,
        attributionControl: true,
        dragging: !touch,
        touchZoom: !touch,
        doubleClickZoom: !touch,
      });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      const layer = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerRef.current = layer;
      setReady(true);
      requestAnimationFrame(() => map.invalidateSize());
    }

    const el = mapElRef.current;
    if (!el) return;

    // Don't pull Leaflet + map tiles until the section is near the screen.
    // Loading them with the hero is enough to crash tight mobile webviews.
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void init();
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!L || !map || !layer) return;

    layer.clearLayers();
    const bounds: [number, number][] = [];

    visible.forEach(({ project, index }) => {
      const text = { title: project.title, location: project.location };
      const color = TONE_COLOR[project.statusTone];
      const number = index + 1;
      const detailHref = localePath(lang, `/projects/${project.id}`);
      const external = mapsLink(project);
      const detailsLabel = lang === "ar" ? "تفاصيل المشروع" : "Project details";

      const icon = L.divIcon({
        className: "sakinah-map-pin",
        html: `<span style="--pin:${color}"><i>${number}</i></span>`,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -32],
      });

      const popupHtml = `
        <div class="sakinah-map-popup-inner">
          <p class="sakinah-map-popup-status" style="color:${color}">${dict.status[project.statusTone]}</p>
          <strong class="sakinah-map-popup-title">${text.title}</strong>
          <p class="sakinah-map-popup-loc">${text.location}</p>
          <div class="sakinah-map-popup-actions">
            <a href="${detailHref}">${detailsLabel}</a>
            <a href="${external}" target="_blank" rel="noopener noreferrer">${dict.projectsMap.openInMaps}</a>
          </div>
        </div>`;

      L.marker([project.coords.lat, project.coords.lng], { icon })
        .bindPopup(popupHtml)
        .addTo(layer);

      bounds.push([project.coords.lat, project.coords.lng]);
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 13 });
    }

    requestAnimationFrame(() => map.invalidateSize());
  }, [ready, visible, dict, lang]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const locked = touchLayout && !mapActive;
    const setHandler = (handler: { enable: () => void; disable: () => void } | undefined) => {
      if (!handler) return;
      if (locked) handler.disable();
      else handler.enable();
    };
    setHandler(map.dragging);
    setHandler(map.touchZoom);
    setHandler(map.doubleClickZoom);
    setHandler(map.boxZoom);
    if (locked) map.closePopup();
  }, [touchLayout, mapActive, ready]);

  return (
    <section id="projects-map" className="bg-paper py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <BlurFade
          inView
          direction="up"
          duration={0.55}
          blur="8px"
          offset={8}
          className="mx-auto max-w-2xl text-center"
        >
          <h2 className="type-h2 text-ink">{dict.projectsMap.heading}</h2>
        </BlurFade>

        <Reveal className="mt-10" delay={80}>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 md:gap-x-8">
            <span className="type-small text-ink/70">{dict.projectsMap.filter}</span>
            {STATUS_FILTERS.map((tone) => {
              const checked = activeTones.has(tone);
              return (
                <button
                  key={tone}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggleTone(tone)}
                  className="inline-flex items-center gap-2.5 type-small text-ink transition hover:opacity-80"
                >
                  <span
                    className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border transition ${
                      checked
                        ? "border-ink/40 bg-ink text-white"
                        : "border-ink/25 bg-white"
                    }`}
                    aria-hidden
                  >
                    {checked ? (
                      <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M2.5 6.5 5 9l4.5-5.5" />
                      </svg>
                    ) : null}
                  </span>
                  <span>{dict.status[tone]}</span>
                  <span
                    className="h-3.5 w-9 rounded-full"
                    style={{ background: TONE_COLOR[tone] }}
                    aria-hidden
                  />
                </button>
              );
            })}
          </div>
        </Reveal>

        <Reveal className="relative mt-10 overflow-hidden border border-ink/10 md:mt-12" delay={120}>
          <div
            ref={mapElRef}
            className="sakinah-map h-[420px] w-full md:h-[520px]"
            role="region"
            aria-label={dict.projectsMap.heading}
          />
          {touchLayout && !mapActive ? (
            <div className="absolute inset-0 z-[1100]">
              <button
                type="button"
                onClick={() => setMapActive(true)}
                className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-ink px-5 py-2.5 type-small text-white shadow-md"
              >
                {dict.projectsMap.useMap}
              </button>
            </div>
          ) : null}
          {touchLayout && mapActive ? (
            <button
              type="button"
              onClick={() => setMapActive(false)}
              className="absolute bottom-4 left-1/2 z-[1100] -translate-x-1/2 bg-white px-5 py-2.5 type-small text-ink shadow-md"
            >
              {dict.projectsMap.leaveMap}
            </button>
          ) : null}
        </Reveal>

        <Reveal className="mt-8" delay={160}>
          {/* Orange stays on the left, greens stack on the right. */}
          <div dir="ltr" className="mx-auto grid max-w-xl grid-cols-2 gap-x-5 gap-y-4 px-1">
            {(
              [
                ["soon"],
                ["available", "sold"],
              ] as ProjectTone[][]
            ).map((tones) => {
              const items = visible.filter(({ project }) =>
                tones.includes(project.statusTone),
              );
              return (
                <ul key={tones.join("-")} className="flex flex-col gap-3">
                  {items.map(({ project, index }) => {
                    const text = { title: project.title, location: project.location };
                    const compact = project.statusTone !== "available";
                    return (
                      <li key={project.id}>
                        <Link
                          href={localePath(lang, `/projects/${project.id}`)}
                          dir={lang === "ar" ? "rtl" : "ltr"}
                          className={`flex items-center gap-2 text-ink/70 transition hover:text-ink ${
                            compact
                              ? "text-[12px] leading-snug"
                              : "type-small"
                          }`}
                        >
                          <span
                            className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${
                              compact ? "h-5 w-5 text-[10px]" : "h-6 w-6 text-[11px]"
                            }`}
                            style={{ background: TONE_COLOR[project.statusTone] }}
                          >
                            {index + 1}
                          </span>
                          <span className="min-w-0">{text.title}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              );
            })}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
