export function PageHero({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
}) {
  return (
    <section className="relative overflow-hidden border-b border-white/10 bg-ink-soft px-6 py-20 md:py-28">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(196,165,116,0.12),transparent_55%)]" />
      <div className="relative mx-auto max-w-4xl text-center">
        {eyebrow ? (
          <p className="font-display text-sm tracking-[0.28em] text-accent">{eyebrow}</p>
        ) : null}
        <h1 className="text-display mt-5 font-display text-4xl text-white md:text-6xl">{title}</h1>
        {description ? (
          <p className="mx-auto mt-6 max-w-2xl text-base leading-8 text-stone md:text-lg">
            {description}
          </p>
        ) : null}
      </div>
    </section>
  );
}
