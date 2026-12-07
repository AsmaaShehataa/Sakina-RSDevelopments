/** Simple line icons for the project stats row (matches the live accent-colour look). */

const svgProps = {
  viewBox: "0 0 64 64",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  className: "h-10 w-10",
};

export function StatIconBuildings() {
  return (
    <svg {...svgProps}>
      <path d="M12 52V20l20-10 20 10v32" />
      <path d="M24 52V32h16v20" />
      <path d="M28 40h8M28 46h8" />
    </svg>
  );
}

export function StatIconUnits() {
  return (
    <svg {...svgProps}>
      <path d="M12 44l20-12 20 12-20 12z" />
      <path d="M12 34l20-12 20 12" />
      <path d="M12 24l20-12 20 12" />
    </svg>
  );
}

export function StatIconArea() {
  return (
    <svg {...svgProps}>
      <rect x="14" y="14" width="36" height="36" />
      <path d="M14 40h20v10" />
    </svg>
  );
}

export function StatIconDelivery() {
  return (
    <svg {...svgProps}>
      <circle cx="32" cy="32" r="18" />
      <path d="M32 18v14l10 6" />
    </svg>
  );
}

export function StatIconFacade() {
  return (
    <svg {...svgProps}>
      <path d="M16 50V22l16-10 16 10v28" />
      <path d="M24 30h4M36 30h4M24 38h4M36 38h4" />
    </svg>
  );
}

export function StatIconBuiltArea() {
  return (
    <svg {...svgProps}>
      <path d="M10 48h44" />
      <path d="M16 48V28h32v20" />
      <path d="M22 28V18h20v10" />
    </svg>
  );
}

/** Pick an icon by a loose keyword match on the Arabic/English label. */
export function iconForStat(label: string) {
  const l = label.toLowerCase();
  if (/مبان|building/.test(l)) return <StatIconBuildings />;
  if (/وحدات|units/.test(l)) return <StatIconUnits />;
  if (/مساحة البناء|built/.test(l)) return <StatIconBuiltArea />;
  if (/مساحة|area|م2|m²|m2/.test(l)) return <StatIconArea />;
  if (/واجهة|facade|style/.test(l)) return <StatIconFacade />;
  if (/استلام|delivery|تسليم/.test(l)) return <StatIconDelivery />;
  return <StatIconUnits />;
}
