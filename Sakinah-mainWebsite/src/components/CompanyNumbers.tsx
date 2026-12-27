import { companyStats, type CompanyStatId } from "@/data/site";
import type { Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { NumberTicker } from "@/components/ui/number-ticker";

/** Stroke icons sized like Saqeefah’s ~80px pictograms. */
function StatIcon({ id }: { id: CompanyStatId }) {
  const common = {
    viewBox: "0 0 48 48",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.1,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: "h-full w-full text-[#b0b0b0]",
    "aria-hidden": true as const,
  };

  switch (id) {
    case "projects":
      return (
        <svg {...common}>
          <path d="M8 42V14l16-8 16 8v28" />
          <path d="M18 42V26h12v16" />
          <path d="M8 20h32" />
          <path d="M22 30h4M22 36h4" />
        </svg>
      );
    case "units":
      return (
        <svg {...common}>
          <path d="M6 42V18l18-12 18 12v24" />
          <path d="M20 42V28h8v14" />
          <path d="M14 24h4M30 24h4M14 30h4M30 30h4" />
        </svg>
      );
    case "years":
      return (
        <svg {...common}>
          <circle cx="24" cy="24" r="16" />
          <path d="M24 12v12l8 5" />
        </svg>
      );
    case "areas":
      return (
        <svg {...common}>
          <path d="M24 6c-9 0-16 7-16 16 0 12 16 20 16 20s16-8 16-20c0-9-7-16-16-16z" />
          <circle cx="24" cy="22" r="5.5" />
        </svg>
      );
    default:
      return null;
  }
}

function StatItem({
  id,
  value,
  suffix,
  label,
  delay,
}: {
  id: CompanyStatId;
  value: number;
  suffix: string;
  label: string;
  delay: number;
}) {
  return (
    // Desktop: 80px icon, 18px label, 39px number.
    // Phones: same 2×2, scaled down, with the number kept under its label.
    <li className="flex items-center gap-x-2 md:mb-[50px] md:items-start md:gap-x-5">
      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center md:h-20 md:w-20">
        <StatIcon id={id} />
      </span>
      <div className="min-w-0 text-start text-black md:relative md:top-2.5 md:flex-1 md:text-[#666]">
        <p className="m-0 text-[13px] font-normal leading-snug md:text-[18px] md:leading-none">
          {label}
        </p>
        <p className="m-0 mt-0.5 text-[22px] font-bold leading-none md:mt-0 md:text-[39px]">
          <span dir="ltr">
            {suffix}
            <NumberTicker
              value={value}
              delay={delay}
              className="tracking-normal text-inherit"
            />
          </span>
        </p>
      </div>
    </li>
  );
}

/**
 * Company stats: 2×2 on phones and desktop.
 * Desktop keeps 80px icons, 18px labels, 39px numbers, 50px row rhythm.
 */
export function CompanyNumbers({ lang }: { lang: Locale }) {
  const labels = getDictionary(lang).companyStats;

  return (
    // .sakifa-profile-list { margin-top: 70px }
    <ul className="mt-7 grid w-full grid-cols-2 gap-x-4 gap-y-5 md:mt-[70px] md:gap-x-8 md:gap-y-0">
      {companyStats.map((stat, index) => (
        <StatItem
          key={stat.id}
          id={stat.id}
          value={stat.value}
          suffix={stat.suffix}
          label={labels[stat.id]}
          delay={index * 0.08}
        />
      ))}
    </ul>
  );
}
