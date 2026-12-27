"use client";

import { useEffect, useRef } from "react";

export type FormError = {
  id: string;
  message: string;
};

export function FormErrorSummary({
  id,
  title,
  errors,
  tone = "light",
}: {
  id: string;
  title: string;
  errors: FormError[];
  tone?: "light" | "dark";
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (errors.length) ref.current?.focus();
  }, [errors]);

  if (!errors.length) return null;

  return (
    <div
      ref={ref}
      id={id}
      role="alert"
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      className={`border px-4 py-3 text-start ${
        tone === "dark"
          ? "border-amber-200/50 bg-ink/40"
          : "border-[#8b4513]/40 bg-[#8b4513]/8"
      }`}
    >
      <h2
        id={`${id}-title`}
        className={`type-small font-medium ${tone === "dark" ? "text-amber-200" : "text-[#8b4513]"}`}
      >
        {title}
      </h2>
      <ul
        className={`mt-2 list-disc space-y-1 ps-5 type-small ${
          tone === "dark" ? "text-white" : "text-ink"
        }`}
      >
        {errors.map((error) => (
          <li key={error.id}>
            <a href={`#${error.id}`} className="underline underline-offset-2">
              {error.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
