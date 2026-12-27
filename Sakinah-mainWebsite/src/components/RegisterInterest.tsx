"use client";

import { useState } from "react";
import { InterestModal } from "@/components/InterestModal";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

type RegisterInterestProps = {
  lang: Locale;
  projectName?: string;
  className?: string;
  /** Visual tone for the trigger button. */
  tone?: "accent" | "outline" | "header" | "header-light";
  /** Override button label (defaults to projectUi.registerInterest). */
  label?: string;
  /** Shorter header label used below the sm breakpoint. */
  compactLabel?: string;
};

/**
 * Opens the Saqeefah-style interest modal.
 * Used as project CTAs and as the header “سجل اهتمامك” button.
 */
export function RegisterInterest({
  lang,
  projectName,
  className = "",
  tone = "accent",
  label,
  compactLabel,
}: RegisterInterestProps) {
  const dict = getDictionary(lang);
  const [open, setOpen] = useState(false);
  const text = label ?? dict.projectUi.registerInterest;
  const isHeader = tone === "header" || tone === "header-light";

  /* Header tones match Saqeefah: plain white pill with black label. */
  const triggerClass =
    tone === "accent"
      ? "inline-flex min-h-12 items-center justify-center bg-accent px-8 type-ui text-white transition hover:brightness-110"
      : tone === "outline"
        ? "inline-flex min-h-12 items-center justify-center border border-ink/20 px-8 type-ui text-ink transition hover:border-accent hover:text-accent"
        : isHeader
          ? "inline-flex min-h-9 items-center justify-center border border-ink bg-white px-2.5 type-label text-ink transition hover:bg-mist sm:px-4"
          : "inline-flex min-h-9 items-center border border-white/30 bg-white/10 px-4 type-label text-white";

  const triggerLabel = compactLabel ? (
    <>
      <span className="sm:hidden">{compactLabel}</span>
      <span className="hidden sm:inline">{text}</span>
    </>
  ) : (
    text
  );

  return (
    <>
      {isHeader ? (
        <ShimmerButton
          type="button"
          onClick={() => setOpen(true)}
          shimmerColor="#c4a574"
          shimmerSize="1.5px"
          shimmerDuration="2.8s"
          borderRadius="0px"
          background="#ffffff"
          hoverBackground="#e8e4db"
          aria-label={text}
          className={`min-h-9 border-ink px-2.5 py-0 type-label text-ink sm:px-4 ${className}`.trim()}
        >
          <span className="relative z-10">{triggerLabel}</span>
        </ShimmerButton>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`${triggerClass} ${className}`.trim()}
          aria-label={text}
        >
          {triggerLabel}
        </button>
      )}
      <InterestModal
        lang={lang}
        open={open}
        onClose={() => setOpen(false)}
        projectName={projectName}
      />
    </>
  );
}
