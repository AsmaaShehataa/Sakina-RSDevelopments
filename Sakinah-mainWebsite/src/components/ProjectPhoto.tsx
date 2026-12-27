"use client";

import Image from "next/image";
import { ViewTransition } from "react";

/** Shared project photo. Same name on the card and the detail hero. */
export function projectPhotoName(id: string) {
  return `project-${id}`;
}

export function ProjectPhoto({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  return (
    <ViewTransition name={projectPhotoName(id)} share="morph" default="none">
      {children}
    </ViewTransition>
  );
}

/** Detail-page hero. Owns the image so the shared name is applied after client navigation. */
export function ProjectHeroPhoto({
  id,
  src,
  alt,
}: {
  id: string;
  src: string;
  alt: string;
}) {
  return (
    <ViewTransition name={projectPhotoName(id)} share="morph" default="none">
      <Image
        src={src}
        alt={alt}
        fill
        priority
        sizes="100vw"
        className="object-cover object-center"
      />
    </ViewTransition>
  );
}
