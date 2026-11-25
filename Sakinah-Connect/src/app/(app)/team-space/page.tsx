"use client";

import { useT } from "@/lib/client/i18n";
import { useCrumbs } from "@/components/shell";

export default function TeamSpacePage() {
  const { t } = useT();
  useCrumbs([{ label: t("team_space.title") }]);

  return (
    <div className="page stack" style={{ gap: 12 }}>
      <h1>{t("team_space.title")}</h1>
      <p className="muted">{t("team_space.coming_soon")}</p>
    </div>
  );
}
