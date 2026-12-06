import { whyPoints } from "@/data/site";

export function WhySakinah() {
  return (
    <section className="bg-ink px-6 py-24 md:py-32">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-3xl text-center">
          <p className="font-display text-sm tracking-[0.28em] text-accent">لماذا سكينة؟</p>
          <div className="section-rule mt-5" />
          <h2 className="mt-8 font-display text-2xl leading-relaxed text-white md:text-4xl md:leading-[1.5]">
            لأننا في «سكينة» نضع احتياجاتك في صميم اهتمامنا ورؤيتنا، بمساحات مدروسة
            بعناية، ومرافق متكاملة، وتصميمات عصرية، وأعلى مستويات الاهتمام بالتفاصيل.
          </h2>
        </div>

        <ul className="mt-16 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {whyPoints.map((point, index) => (
            <li key={point.title} className="border-t border-white/10 pt-6">
              <span className="font-display text-xs tracking-[0.25em] text-accent">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-3 font-display text-2xl text-white">{point.title}</h3>
              <p className="mt-3 text-sm leading-7 text-stone">{point.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
