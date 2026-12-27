import Image from "next/image";
import { ProjectHeroPhoto } from "@/components/ProjectPhoto";

/** Full-bleed hero with a background photo and dark overlay (used by /projects and project pages). */
export function ImageHero({
  image,
  alt = "",
  className = "",
  children,
  /** Live Salient “Navigate to the next section” arrow. */
  scrollHref,
  scrollLabel,
  /** Pin content toward the bottom (projects page) vs vertically centered. */
  contentAlign = "center",
  /** Entrance scale/fade on the background image. */
  animateBackground = false,
  /** When set, this photo is the shared project image from the listing card. */
  projectId,
}: {
  image: string;
  alt?: string;
  className?: string;
  children: React.ReactNode;
  scrollHref?: string;
  scrollLabel?: string;
  contentAlign?: "center" | "end";
  animateBackground?: boolean;
  projectId?: string;
}) {
  const alignClass =
    contentAlign === "end"
      ? "justify-end pb-28 pt-32 md:pb-36 md:pt-40"
      : "justify-center";

  return (
    <section
      className={`relative isolate flex overflow-hidden bg-ink ${className}`}
    >
      <div className={`absolute inset-0 -z-20 ${animateBackground ? "animate-veil" : ""}`}>
        {projectId ? (
          <ProjectHeroPhoto id={projectId} src={image} alt={alt} />
        ) : (
          <Image
            src={image}
            alt={alt}
            fill
            priority
            sizes="100vw"
            className={`object-cover object-center ${animateBackground ? "scale-105" : ""}`}
          />
        )}
      </div>
      {/* Soft dark veil — close to the live Salient overlay, not a heavy black wash. */}
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink/55 via-ink/40 to-ink/75" />

      <div className={`relative mx-auto flex h-full w-full max-w-7xl flex-col px-6 ${alignClass}`}>
        {children}
      </div>

      {scrollHref ? (
        <a
          href={scrollHref}
          className="animate-scroll-arrow absolute bottom-8 left-1/2 z-10 flex -translate-x-1/2 items-center justify-center text-white"
          aria-label={scrollLabel ?? "Scroll to next section"}
        >
          <svg className="h-[68px] w-10" viewBox="0 0 40 50" fill="none" aria-hidden="true">
            <path d="M20 0 L20 51" stroke="currentColor" strokeWidth="2" />
            <polyline
              points="12,44 20,52 28,44"
              stroke="currentColor"
              strokeWidth="2"
              fill="none"
            />
          </svg>
        </a>
      ) : null}
    </section>
  );
}
