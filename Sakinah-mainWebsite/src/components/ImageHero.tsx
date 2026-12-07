import Image from "next/image";

/** Full-bleed hero with a background photo and dark overlay (used by /projects and project pages). */
export function ImageHero({
  image,
  alt = "",
  className = "",
  children,
}: {
  image: string;
  alt?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`relative isolate overflow-hidden bg-ink ${className}`}>
      <Image
        src={image}
        alt={alt}
        fill
        priority
        sizes="100vw"
        className="-z-20 object-cover"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink/75 via-ink/65 to-ink/90" />
      <div className="relative mx-auto flex h-full max-w-7xl flex-col justify-center px-6">
        {children}
      </div>
    </section>
  );
}
