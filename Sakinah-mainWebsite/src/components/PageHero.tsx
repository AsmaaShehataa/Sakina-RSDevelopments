export function PageHero({
  eyebrow,
  title,
  description,
  className = "",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  className?: string;
}) {
  return (
    <section
      className={`relative overflow-hidden border-b border-white/10 bg-ink-soft px-6 py-20 md:py-28 ${className}`.trim()}
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(196,165,116,0.12),transparent_55%)]" />
      <div className="relative mx-auto max-w-4xl text-center">
        {eyebrow ? (
          <p className="animate-rise type-eyebrow text-accent">{eyebrow}</p>
        ) : null}
        <h1 className="animate-rise-delay mt-5 type-h1 text-white">{title}</h1>
        {description ? (
          <p className="animate-rise-delay-2 mx-auto mt-6 max-w-2xl type-lead leading-8 text-stone">
            {description}
          </p>
        ) : null}
      </div>
    </section>
  );
}
