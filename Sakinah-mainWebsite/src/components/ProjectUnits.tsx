import { RegisterInterest } from "@/components/RegisterInterest";
import type { Locale } from "@/i18n/config";
import type { CmsBuilding, CmsUnit } from "@/lib/strapi";

const AVAILABILITY_STYLES: Record<CmsUnit["availability"], string> = {
  available: "bg-[#8CC63F]/15 text-[#3d6b14] border-[#8CC63F]/40",
  reserved: "bg-[#F7941D]/15 text-[#9a5400] border-[#F7941D]/40",
  sold: "bg-ink/10 text-ink/70 border-ink/20",
};

const LABELS = {
  ar: {
    eyebrow: "الوحدات المتاحة",
    heading: "المباني والوحدات",
    floor: "الدور",
    area: "المساحة",
    bedrooms: "الغرف",
    bathrooms: "الحمامات",
    price: "السعر",
    floorPlan: "مخطط الوحدة",
    inquire: "استفسر عن الوحدة",
    types: {
      apartment: "شقة",
      duplex: "دوبلكس",
      penthouse: "بنتهاوس",
      villa: "فيلا",
    },
    availability: {
      available: "متاح",
      reserved: "محجوز",
      sold: "مباع",
    },
  },
  en: {
    eyebrow: "UNITS & AVAILABILITY",
    heading: "Buildings & Units",
    floor: "Floor",
    area: "Area",
    bedrooms: "Bedrooms",
    bathrooms: "Bathrooms",
    price: "Price",
    floorPlan: "Floor plan",
    inquire: "Inquire about unit",
    types: {
      apartment: "Apartment",
      duplex: "Duplex",
      penthouse: "Penthouse",
      villa: "Villa",
    },
    availability: {
      available: "Available",
      reserved: "Reserved",
      sold: "Sold",
    },
  },
} as const;

export function ProjectUnits({
  lang,
  projectTitle,
  buildings,
}: {
  lang: Locale;
  projectTitle: string;
  buildings: CmsBuilding[];
}) {
  const nonEmpty = buildings.filter((b) => b.units.length > 0);
  if (nonEmpty.length === 0) return null;

  const t = LABELS[lang];
  const localeCode = lang === "ar" ? "ar-EG" : "en-US";

  return (
    <section className="border-t border-ink/10 bg-paper px-6 py-20 md:py-28">
      <div className="mx-auto max-w-7xl">
        <p className="type-eyebrow text-accent">
          <span aria-hidden="true">━ </span>
          {t.eyebrow}
        </p>
        <h2 className="mt-4 type-h2 text-ink">{t.heading}</h2>

        <div className="mt-12 space-y-12">
          {nonEmpty.map((building) => (
            <div key={building.id}>
              <h3 className="type-h3 text-ink">{building.name}</h3>
              <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {building.units.map((unit) => (
                  <article
                    key={unit.id}
                    className="flex flex-col justify-between border border-ink/12 bg-white p-6 transition hover:border-accent/50"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="type-h4 text-ink">{unit.unitNumber}</p>
                          <p className="mt-1 type-small text-ink/70">{t.types[unit.unitType]}</p>
                        </div>
                        <span
                          className={`inline-flex border px-2.5 py-1 type-label ${AVAILABILITY_STYLES[unit.availability]}`}
                        >
                          {t.availability[unit.availability]}
                        </span>
                      </div>

                      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-ink/10 pt-4 type-small">
                        {unit.areaSqm != null ? (
                          <div>
                            <dt className="text-ink/70">{t.area}</dt>
                            <dd className="mt-0.5 font-medium text-ink">
                              {unit.areaSqm} {lang === "ar" ? "م²" : "m²"}
                            </dd>
                          </div>
                        ) : null}
                        {unit.floor != null ? (
                          <div>
                            <dt className="text-ink/70">{t.floor}</dt>
                            <dd className="mt-0.5 font-medium text-ink">{unit.floor}</dd>
                          </div>
                        ) : null}
                        {unit.bedrooms != null ? (
                          <div>
                            <dt className="text-ink/70">{t.bedrooms}</dt>
                            <dd className="mt-0.5 font-medium text-ink">{unit.bedrooms}</dd>
                          </div>
                        ) : null}
                        {unit.bathrooms != null ? (
                          <div>
                            <dt className="text-ink/70">{t.bathrooms}</dt>
                            <dd className="mt-0.5 font-medium text-ink">{unit.bathrooms}</dd>
                          </div>
                        ) : null}
                      </dl>

                      {unit.price != null ? (
                        <p className="mt-4 type-h4 text-accent" dir="ltr">
                          {new Intl.NumberFormat(localeCode).format(unit.price)} {unit.currency}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      {unit.availability === "available" ? (
                        <RegisterInterest
                          lang={lang}
                          projectName={`${projectTitle} — ${unit.unitNumber}`}
                          label={t.inquire}
                          className="w-full"
                        />
                      ) : null}
                      {unit.floorPlan ? (
                        <a
                          href={unit.floorPlan}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-10 w-full items-center justify-center border border-ink/20 px-4 type-small text-ink transition hover:border-accent hover:text-accent"
                        >
                          {t.floorPlan}
                        </a>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
