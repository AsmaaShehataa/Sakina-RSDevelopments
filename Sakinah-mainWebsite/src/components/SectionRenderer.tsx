
import Link from "next/link";
import type { Locale } from "@/i18n/config";
import type { CmsProject, CmsSection } from "@/lib/strapi";
import { strapiMediaUrl } from "@/lib/strapi";
import { ProjectsGrid } from "@/components/ProjectsGrid";
import { Contact } from "@/components/Contact";
import { getDictionary } from "@/i18n/dictionaries";
import { FeatureIcon, isFeatureKey } from "@/components/FeatureIcons";

type Props = {
  sections: CmsSection[];
  lang: Locale;
  projects: CmsProject[];
};

type MediaLike = {
  url?: string;
  alternativeText?: string;
};

export function SectionRenderer({ sections, lang, projects }: Props) {
  const dict = getDictionary(lang);

  return (
    <>
      {sections.map((section, idx) => {
        const key = `${section.__component}-${section.id ?? idx}`;

        switch (section.__component) {
          case "sections.hero": {
            const title = String(section.title ?? "");
            const subtitle = section.subtitle ? String(section.subtitle) : "";
            const ctaLabel = section.ctaLabel ? String(section.ctaLabel) : "";
            const ctaHref = section.ctaHref ? String(section.ctaHref) : "";

            const backgroundImage = section.backgroundImage as
              | MediaLike
              | undefined;

            const bg = strapiMediaUrl(
              backgroundImage?.url ??
                (typeof section.imagePath === "string"
                  ? section.imagePath
                  : undefined)
            );

            return (
              <section
                key={key}
                className="relative flex min-h-[55vh] items-center justify-center overflow-hidden bg-slate-950 px-6 py-24 text-center text-white"
              >
                {bg && (
                  <img
                    src={bg}
                    alt={title}
                    className="absolute inset-0 h-full w-full object-cover opacity-40"
                  />
                )}

                <div className="relative z-10 mx-auto max-w-3xl space-y-5">
                  <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
                    {title}
                  </h1>

                  {subtitle && (
                    <p className="text-base text-white/80 sm:text-lg">
                      {subtitle}
                    </p>
                  )}

                  {ctaLabel && ctaHref && (
                    <div className="pt-2">
                      <Link
                        href={ctaHref}
                        className="inline-flex items-center rounded-full bg-white px-7 py-3 text-sm font-medium text-slate-950 transition hover:bg-white/90"
                      >
                        {ctaLabel}
                      </Link>
                    </div>
                  )}
                </div>
              </section>
            );
          }

          case "sections.projects-grid":
          case "sections.projects-slider": {
            const heading = section.heading ? String(section.heading) : "";
            const subtitle = section.subtitle ? String(section.subtitle) : "";
            const limit =
              typeof section.limit === "number" ? section.limit : 6;
            const onlyAvailable = Boolean(section.onlyAvailable);

            const filtered = (
              onlyAvailable
                ? projects.filter((p) => p.statusTone === "available")
                : projects
            ).slice(0, limit);

            return (
              <section
                key={key}
                className="mx-auto max-w-7xl px-6 py-16"
              >
                {heading && (
                  <div className="mb-10 max-w-2xl space-y-2">
                    <h2 className="text-2xl font-semibold sm:text-3xl">
                      {heading}
                    </h2>

                    {subtitle && (
                      <p className="text-sm text-slate-600">{subtitle}</p>
                    )}
                  </div>
                )}

                <ProjectsGrid
                  lang={lang}
                  tone="light"
                  items={filtered}
                  labels={{
                    status: dict.status,
                    projects: dict.projects,
                    empty: dict.projectsSection.empty,
                  }}
                />
              </section>
            );
          }

          case "sections.text-image": {
            const heading = section.heading ? String(section.heading) : "";
            const body = section.body ? String(section.body) : "";

            const image = section.image as MediaLike | undefined;

            const img = strapiMediaUrl(
              image?.url ??
                (typeof section.imagePath === "string"
                  ? section.imagePath
                  : undefined)
            );

            const imageLeft = section.imagePosition === "left";

            return (
              <section
                key={key}
                className="mx-auto max-w-7xl px-6 py-16"
              >
                <div className="grid items-center gap-10 md:grid-cols-2">
                  <div className={imageLeft ? "md:order-2" : ""}>
                    {heading && (
                      <h2 className="mb-4 text-2xl font-semibold sm:text-3xl">
                        {heading}
                      </h2>
                    )}

                    {body && (
                      <p className="whitespace-pre-line leading-relaxed text-slate-700">
                        {body}
                      </p>
                    )}
                  </div>

                  {img && (
                    <div className={imageLeft ? "md:order-1" : ""}>
                      <img
                        src={img}
                        alt={image?.alternativeText || heading}
                        className="w-full rounded-2xl object-cover shadow-sm"
                      />
                    </div>
                  )}
                </div>
              </section>
            );
          }

          case "sections.features": {
            const heading = section.heading ? String(section.heading) : "";
            const subtitle = section.subtitle ? String(section.subtitle) : "";

            const items = Array.isArray(section.items)
              ? (section.items as Array<{
                  title?: string;
                  description?: string;
                  icon?: string;
                }>)
              : [];

            return (
              <section key={key} className="bg-slate-50 py-16">
                <div className="mx-auto max-w-7xl px-6">
                  {heading && (
                    <div className="mb-10 max-w-2xl space-y-2">
                      <h2 className="text-2xl font-semibold sm:text-3xl">
                        {heading}
                      </h2>

                      {subtitle && (
                        <p className="text-sm text-slate-600">{subtitle}</p>
                      )}
                    </div>
                  )}

                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((item, i) => {
                      const validIcon =
                        typeof item.icon === "string" &&
                        isFeatureKey(item.icon)
                          ? item.icon
                          : null;

                      return (
                        <div
                          key={i}
                          className="rounded-2xl border border-slate-200 bg-white p-6"
                        >
                          {validIcon && (
                            <FeatureIcon
                              feature={validIcon}
                              className="mb-4 h-8 w-8 text-slate-700"
                            />
                          )}

                          <h3 className="mb-2 text-lg font-medium">
                            {item.title}
                          </h3>

                          {item.description && (
                            <p className="text-sm leading-relaxed text-slate-600">
                              {item.description}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          }

          case "sections.statistics": {
            const heading = section.heading ? String(section.heading) : "";

            const items = Array.isArray(section.items)
              ? (section.items as Array<{
                  label?: string;
                  value?: string;
                }>)
              : [];

            return (
              <section
                key={key}
                className="mx-auto max-w-7xl px-6 py-16"
              >
                {heading && (
                  <h2 className="mb-10 text-center text-2xl font-semibold sm:text-3xl">
                    {heading}
                  </h2>
                )}

                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                  {items.map((item, i) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-slate-200 p-6 text-center"
                    >
                      <div className="text-3xl font-semibold text-slate-900">
                        {item.value}
                      </div>

                      <div className="mt-2 text-sm text-slate-600">
                        {item.label}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          case "sections.gallery": {
            const heading = section.heading ? String(section.heading) : "";
            const subtitle = section.subtitle ? String(section.subtitle) : "";

            const images = Array.isArray(section.images)
              ? (section.images as MediaLike[])
              : [];

            return (
              <section
                key={key}
                className="mx-auto max-w-7xl px-6 py-16"
              >
                {(heading || subtitle) && (
                  <div className="mb-10 max-w-2xl space-y-2">
                    {heading && (
                      <h2 className="text-2xl font-semibold sm:text-3xl">
                        {heading}
                      </h2>
                    )}

                    {subtitle && (
                      <p className="text-sm text-slate-600">{subtitle}</p>
                    )}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {images.map((img, i) => {
                    const url = strapiMediaUrl(img.url);

                    if (!url) return null;

                    return (
                      <img
                        key={i}
                        src={url}
                        alt={img.alternativeText || heading || "Gallery"}
                        className="aspect-[4/3] w-full rounded-2xl object-cover"
                      />
                    );
                  })}
                </div>
              </section>
            );
          }

          case "sections.testimonials": {
            const heading = section.heading ? String(section.heading) : "";

            const items = Array.isArray(section.items)
              ? (section.items as Array<{
                  author?: string;
                  role?: string;
                  quote?: string;
                  rating?: number;
                }>)
              : [];

            return (
              <section key={key} className="bg-slate-50 py-16">
                <div className="mx-auto max-w-7xl px-6">
                  {heading && (
                    <h2 className="mb-10 text-center text-2xl font-semibold sm:text-3xl">
                      {heading}
                    </h2>
                  )}

                  <div className="grid gap-6 md:grid-cols-3">
                    {items.map((item, i) => {
                      const rating =
                        typeof item.rating === "number" &&
                        Number.isFinite(item.rating)
                          ? Math.min(5, Math.max(1, Math.floor(item.rating)))
                          : 5;

                      return (
                        <blockquote
                          key={i}
                          className="rounded-2xl border border-slate-200 bg-white p-6"
                        >
                          <div
                            className="mb-4 flex text-amber-500"
                            role="img"
                            aria-label={`${rating} out of 5 stars`}
                          >
                            {Array.from({ length: 5 }, (_, starIndex) => (
                              <span key={starIndex}>
                                {starIndex < rating ? "★" : "☆"}
                              </span>
                            ))}
                          </div>

                          <p className="text-sm leading-relaxed text-slate-700">
                            &ldquo;{item.quote}&rdquo;
                          </p>

                          <footer className="mt-4 text-sm font-medium text-slate-900">
                            {item.author}

                            {item.role ? (
                              <span className="font-normal text-slate-500">
                                {" "}· {item.role}
                              </span>
                            ) : null}
                          </footer>
                        </blockquote>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          }

          case "sections.cta": {
            const heading = section.heading ? String(section.heading) : "";
            const body = section.body ? String(section.body) : "";
            const buttonLabel = section.buttonLabel
              ? String(section.buttonLabel)
              : "";
            const buttonHref = section.buttonHref
              ? String(section.buttonHref)
              : "";

            return (
              <section
                key={key}
                className="mx-auto max-w-5xl px-6 py-16"
              >
                <div className="rounded-3xl bg-slate-950 px-8 py-14 text-center text-white">
                  {heading && (
                    <h2 className="text-2xl font-semibold sm:text-3xl">
                      {heading}
                    </h2>
                  )}

                  {body && (
                    <p className="mx-auto mt-3 max-w-2xl text-sm text-white/80">
                      {body}
                    </p>
                  )}

                  {buttonLabel && buttonHref && (
                    <div className="mt-6">
                      <Link
                        href={buttonHref}
                        className="inline-flex items-center rounded-full bg-white px-7 py-3 text-sm font-medium text-slate-950 transition hover:bg-white/90"
                      >
                        {buttonLabel}
                      </Link>
                    </div>
                  )}
                </div>
              </section>
            );
          }

          case "sections.contact-section": {
            const heading = section.heading ? String(section.heading) : "";
            const subtitle = section.subtitle ? String(section.subtitle) : "";
            const showForm = section.showForm !== false;

            return (
              <section key={key} className="mx-auto max-w-7xl px-6 py-16">
                {(heading || subtitle) && (
                  <div className="mb-10 max-w-2xl">
                    {heading && (
                      <h2 className="mb-3 text-2xl font-semibold sm:text-3xl">
                        {heading}
                      </h2>
                    )}

                    {subtitle && (
                      <p className="text-sm leading-relaxed text-slate-600">
                        {subtitle}
                      </p>
                    )}
                  </div>
                )}

                {showForm && (
                  <Contact
                    lang={lang}
                    labels={dict.contact}
                  />
                )}
              </section>
            );
          }

          default:
            // Unknown section types are skipped safely so new Strapi components never break the page.
            return null;
        }
      })}
    </>
  );
}
