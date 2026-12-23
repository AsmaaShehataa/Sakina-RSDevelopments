import { site } from "@/data/site";
import type { Dictionary } from "@/i18n/dictionaries";
import type { SiteSettings } from "@/lib/strapi";

/** Contact intro on the hero photo — light wash on the copy side, building visible beside it. */
export function ContactBrief({
  labels,
  settings,
}: {
  labels: Dictionary["contact"];
  settings?: SiteSettings;
}) {
  const email = settings?.email ?? site.email;
  const phone = settings?.phone ?? site.phone;
  const phoneHref = settings?.phoneHref ?? site.phoneHref;
  const address = settings?.address || labels.address;
  const hoursHq = settings?.hoursHq || labels.hoursHq;
  const hoursSales = settings?.hoursSales || labels.hoursSales;
  return (
    <section className="relative isolate overflow-hidden px-6 py-16 md:min-h-[78vh] md:py-24">
      <img
        src="/images/hero/slide-1.jpg"
        alt=""
        className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-center"
      />
      {/* Soft wash only behind the copy so the building stays visible. */}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-[#f6f6f6] from-0% via-[#f6f6f6] via-[42%] to-transparent to-[78%] rtl:bg-gradient-to-l" />
      <div className="relative mx-auto max-w-7xl">
        <div className="max-w-md">
          <h1 className="type-h1 text-ink">{labels.heading}</h1>

          <div className="mt-10 space-y-9">
            <div>
              <p className="type-body font-semibold text-ink">{labels.headquartersTitle}</p>
              <p className="mt-3 flex items-start gap-2.5 type-small leading-7 text-ink/75">
                <PinIcon className="mt-1 shrink-0" />
                <span>{address}</span>
              </p>
            </div>

            <div className="grid gap-8">
              <div>
                <p className="type-small font-semibold text-ink">{labels.labels.email}</p>
                <a
                  href={`mailto:${email}`}
                  className="mt-3 inline-flex items-center gap-2.5 type-small text-ink/80 transition hover:text-accent"
                  dir="ltr"
                >
                  <AtIcon className="shrink-0" />
                  <span>{email}</span>
                </a>
              </div>
              <div>
                <p className="type-small font-semibold text-ink">{labels.labels.phone}</p>
                <a
                  href={phoneHref}
                  className="mt-3 inline-flex items-center gap-2.5 type-small text-ink/80 transition hover:text-accent"
                  dir="ltr"
                >
                  <PhoneIcon className="shrink-0" />
                  <span>{phone}</span>
                </a>
              </div>
            </div>

            <div>
              <p className="type-small font-semibold text-ink">{labels.labels.hours}</p>
              <p className="mt-3 type-small leading-7 text-ink/75">{hoursHq}</p>
              <p className="mt-1 type-small leading-7 text-ink/75">{hoursSales}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function PinIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 30"
      className={`h-4 w-2.5 fill-ink ${className ?? ""}`}
      aria-hidden
    >
      <path d="M19.21 7.54A8.37 8.37 0 0 0 16.93 3.2 9.79 9.79 0 0 0 3.02 2.63 10.5 10.5 0 0 0 .28 6.79c-.68 1.96.0 3.66.73 5.47.8 1.96 1.67 3.89 2.54 5.82L6.7 25.04c.52 1.16 2.15 5.42 2.75 5.39.46-.03 1.96-3.56 2.42-4.48 1.84-3.67 3.62-7.37 5.22-11.15.35-.83.69-1.67 1.02-2.51.58-1.46 1.32-3.15 1.1-4.75M9.69 14.5a4.71 4.71 0 1 1 4.71-4.71 4.71 4.71 0 0 1-4.71 4.71" />
    </svg>
  );
}

function AtIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`h-4 w-4 fill-ink ${className ?? ""}`}
      aria-hidden
    >
      <path d="M31.35 13.8a15.5 15.5 0 0 0-30.72 4.22 15.61 15.61 0 0 0 13.31 13.35 16.06 16.06 0 0 0 2.08.14 15.35 15.35 0 0 0 7.97-2.22 1.5 1.5 0 0 0-1.55-2.57 12.5 12.5 0 1 1-4.79-23.11 12.5 12.5 0 0 1 10.16 16.49 2.17 2.17 0 0 1-2.08 1.41 2.24 2.24 0 0 1-2.24-2.24v-9.27a1.5 1.5 0 0 0-3 0v.01a7.5 7.5 0 1 0 .54 11.52 5.22 5.22 0 0 0 4.69 2.96 5.17 5.17 0 0 0 4.92-3.42 15.54 15.54 0 0 0 .7-7.28zM16 20.5a4.5 4.5 0 1 1 4.5-4.5 4.5 4.5 0 0 1-4.5 4.5z" />
    </svg>
  );
}

function PhoneIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`h-4 w-4 fill-ink ${className ?? ""}`}
      aria-hidden
    >
      <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm4.2 13.35a1.1 1.1 0 0 1-1.52 0l-1.4-1.4a1.1 1.1 0 0 1 0-1.52l.55-.55a7.4 7.4 0 0 0-3.3-3.3l-.55.55a1.1 1.1 0 0 1-1.52 0l-1.4-1.4a1.1 1.1 0 0 1 0-1.52l.7-.7a1.5 1.5 0 0 1 1.7-.28 11.2 11.2 0 0 1 6.52 6.52 1.5 1.5 0 0 1-.28 1.7z" />
    </svg>
  );
}
