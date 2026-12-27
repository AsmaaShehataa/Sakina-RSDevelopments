"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { site } from "@/data/site";
import { localePath, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

/** Photos stay brief; video advances near the end (before the baked-in title card). */
const IMAGE_MS = 4500;
const FADE_MS = 900;
/** Skip the clip’s closing SAKINAH / Arabic title plate so it doesn’t clash with our headline. */
const VIDEO_END_PAD_S = 12;
/** Hold the opening still until playback has moved past the first frames. */
const POSTER_HOLD_S = 0.35;

const PHONE_MEDIA_QUERY = "(max-width: 1024px), (pointer: coarse), (hover: none)";

function isPhoneHero() {
  if (typeof navigator === "undefined" || typeof window === "undefined") return true;
  const ua = navigator.userAgent;
  const iOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return (
    iOS ||
    /Android|WhatsApp|Instagram|FBAN|FBAV|Line\//i.test(ua) ||
    window.matchMedia(PHONE_MEDIA_QUERY).matches
  );
}

function subscribePhoneHero(onChange: () => void) {
  const media = window.matchMedia(PHONE_MEDIA_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

const getServerPhoneHero = () => true;

export function Hero({ lang }: { lang: Locale }) {
  const dict = getDictionary(lang);
  const slides = site.heroSlides;
  /**
   * Phones never receive a video element. Hero video playback crashed this
   * iPhone, so the phone hero is one still photo. Desktop still plays the clip.
   * The first HTML is the still as well, so a phone cannot start a video while
   * the page is opening.
   */
  const phoneStill = useSyncExternalStore(
    subscribePhoneHero,
    isPhoneHero,
    getServerPhoneHero,
  );
  const videoSrc = phoneStill ? null : site.heroVideo;
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [active, setActive] = useState(0);
  /** Slides kept in the DOM during a crossfade. Inactive slides otherwise stay unmounted. */
  const [held, setHeld] = useState<number[]>([0]);
  const [trackedActive, setTrackedActive] = useState(0);
  /** False on the first fade frame so the incoming slide can start transparent. */
  const [fadeOn, setFadeOn] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const paused = pageHidden || hoverPaused;
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const posterHeld = useRef(true);

  useEffect(() => {
    if (phoneStill || paused || slides.length < 2) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return;

    // Video: wait for natural `ended` (handled below). Images: timed dwell.
    if (slides[active]?.type === "video") return;

    const id = window.setTimeout(() => {
      setActive((i) => (i + 1) % slides.length);
    }, IMAGE_MS);
    return () => window.clearTimeout(id);
  }, [active, paused, phoneStill, slides]);

  useEffect(() => {
    const onVisibility = () => setPageHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  if (!phoneStill && active !== trackedActive) {
    setTrackedActive(active);
    setHeld(reduceMotion ? [active] : [trackedActive, active]);
    setFadeOn(false);
  }

  if (reduceMotion && held.length > 1) {
    setHeld([active]);
  }

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduceMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (phoneStill || held.length < 2 || reduceMotion) return;
    const start = window.setTimeout(() => setFadeOn(true), 30);
    const timer = window.setTimeout(() => {
      setHeld([active]);
      setFadeOn(false);
    }, FADE_MS + 30);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(timer);
    };
  }, [active, held.length, phoneStill, reduceMotion]);

  useEffect(() => {
    if (phoneStill) return;
    videoRefs.current.forEach((video, i) => {
      if (!video) return;
      if (i === active && slides[i]?.type === "video") {
        if (paused) {
          video.pause();
        } else if (video.paused) {
          video.muted = true;
          void video.play().catch(() => {});
        }
      } else {
        video.pause();
      }
    });
  }, [active, paused, phoneStill, slides, videoSrc]);

  const revealVideo = (video: HTMLVideoElement) => {
    if (!posterHeld.current) return;
    if (video.paused || video.ended || video.currentTime < POSTER_HOLD_S) return;
    posterHeld.current = false;
    setVideoPlaying(true);
  };

  const goNext = () => setActive((i) => (i + 1) % slides.length);
  const activeIsVideo = !phoneStill && slides[active]?.type === "video";

  return (
    <section
      className="relative flex min-h-lvh items-center justify-center overflow-hidden"
      aria-roledescription={phoneStill ? undefined : "carousel"}
      aria-label={dict.hero.title}
    >
      <div className="absolute inset-0">
        {phoneStill ? (
          <img
            src={site.heroMobileStill}
            alt=""
            fetchPriority="high"
            decoding="sync"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        ) : (
          slides.map((slide, i) => {
            const isActive = i === active;
            // Keep the outgoing slide mounted for the fade, then drop it so the page doesn't decode every frame.
            if (!held.includes(i)) return null;
            const fading = held.length > 1 && !reduceMotion;
            const opacity = fading
              ? fadeOn
                ? isActive
                  ? 1
                  : 0
                : isActive
                  ? 0
                  : 1
              : isActive
                ? 1
                : 0;
            return (
              <div
                key={slide.src}
                className={`absolute inset-0 ${
                  fading ? "transition-opacity duration-[900ms] ease-in-out motion-reduce:transition-none" : ""
                }`}
                style={{
                  opacity,
                  zIndex: isActive ? 1 : 0,
                  backgroundImage:
                    slide.type === "video" ? `url(${site.heroVideoPoster})` : undefined,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
                aria-hidden={!isActive}
              >
                {slide.type === "image" ? (
                  // Original file, not the image optimizer — optimizer output was soft on phones.
                  <img
                    src={slide.src}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover object-center"
                  />
                ) : (
                  <>
                    {videoSrc ? (
                      <video
                        key={videoSrc}
                        ref={(el) => {
                          videoRefs.current[i] = el;
                        }}
                        className="absolute inset-0 z-0 h-full w-full object-cover object-center [transform:translateZ(0)]"
                        src={videoSrc}
                        poster={site.heroVideoPoster}
                        muted
                        playsInline
                        autoPlay
                        preload="metadata"
                        onLoadStart={() => {
                          posterHeld.current = true;
                          setVideoPlaying(false);
                        }}
                        onPlaying={(e) => revealVideo(e.currentTarget)}
                        onTimeUpdate={(e) => {
                          const v = e.currentTarget;
                          revealVideo(v);
                          // Desktop skips the closing title card.
                          if (i !== active || paused) return;
                          if (!Number.isFinite(v.duration) || v.duration <= VIDEO_END_PAD_S) return;
                          if (v.currentTime >= v.duration - VIDEO_END_PAD_S) {
                            v.pause();
                            goNext();
                          }
                        }}
                        onEnded={() => {
                          if (i === active && !paused) goNext();
                        }}
                      />
                    ) : null}
                    <img
                      src={site.heroVideoPoster}
                      alt=""
                      fetchPriority="high"
                      decoding="async"
                      className={`absolute inset-0 z-[1] h-full w-full object-cover object-center [transform:translateZ(0)] ${
                        videoPlaying ? "opacity-0" : "opacity-100"
                      }`}
                    />
                  </>
                )}
              </div>
            );
          })
        )}
        {/*
          Video: Saqeefah-light — only a soft bottom fade for CTAs/pager (no center haze).
          Photos: stronger wash for baked-in type / bright façades.
        */}
        <div
          className={`pointer-events-none absolute inset-0 z-[2] [transform:translateZ(0)] transition-opacity duration-700 ${
            activeIsVideo
              ? "bg-gradient-to-b from-ink/20 via-transparent to-ink/55"
              : "bg-gradient-to-b from-ink/55 via-ink/48 to-ink"
          }`}
        />
        {!activeIsVideo && !phoneStill ? (
          <div className="pointer-events-none absolute inset-0 z-[2] bg-[radial-gradient(ellipse_at_center,rgba(12,13,15,0.78)_0%,rgba(12,13,15,0.48)_38%,rgba(12,13,15,0.18)_62%,transparent_78%)]" />
        ) : null}
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-col items-center px-6 pb-24 pt-28 text-center [transform:translateZ(0)]">
        {/* Soft local lift for photo slides only — video stays clear */}
        {!activeIsVideo && !phoneStill ? (
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-[14%] h-[56%] w-[min(100%,48rem)] -translate-x-1/2 rounded-[100%] bg-ink/50 blur-3xl"
          />
        ) : null}
        <p className="relative animate-rise type-eyebrow text-accent [text-shadow:0_1px_10px_rgba(12,13,15,0.45)]">
          {dict.brand.eyebrow}
        </p>
        <h1 className="relative animate-rise-delay mt-6 type-display font-normal text-white [text-shadow:0_2px_18px_rgba(12,13,15,0.55)]">
          {dict.hero.title}
        </h1>
        <p className="relative animate-rise-delay-2 mt-8 max-w-2xl type-lead text-white/90 [text-shadow:0_1px_14px_rgba(12,13,15,0.5)]">
          {dict.hero.subtitle}
        </p>
        <div className="relative animate-rise-delay-2 mt-10 flex flex-wrap items-center justify-center gap-4">
          <Link
            href={localePath(lang, "/about")}
            className="inline-flex min-h-12 items-center justify-center border border-white/35 bg-white/10 px-8 type-ui text-white transition hover:border-white hover:bg-white hover:text-ink"
          >
            {dict.hero.ctaAbout}
          </Link>
          <Link
            href={localePath(lang, "/projects")}
            className="inline-flex min-h-12 items-center justify-center px-6 type-ui text-white/80 underline-offset-8 transition hover:text-white hover:underline"
          >
            {dict.hero.ctaProjects}
          </Link>
        </div>
      </div>

      {phoneStill ? null : (
        <div
          className="absolute bottom-20 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2"
          onMouseEnter={() => setHoverPaused(true)}
          onMouseLeave={() => setHoverPaused(false)}
          onFocusCapture={() => setHoverPaused(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setHoverPaused(false);
            }
          }}
        >
          <div className="flex gap-2" role="tablist" aria-label="Hero slides">
          {slides.map((slide, i) => (
            <button
              key={slide.src}
              type="button"
              role="tab"
              aria-selected={i === active}
              aria-label={`Slide ${i + 1}`}
              className={`h-1.5 w-7 transition ${
                i === active ? "bg-white" : "bg-white/35 hover:bg-white/60"
              }`}
              onClick={() => setActive(i)}
            />
          ))}
          </div>
        </div>
      )}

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
