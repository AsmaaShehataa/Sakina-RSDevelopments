import type { Metadata } from "next";
import { PageHero } from "@/components/PageHero";
import { PageShell } from "@/components/PageShell";
import { ProjectsGrid } from "@/components/ProjectsGrid";

export const metadata: Metadata = {
  title: "المشروعات",
  description:
    "تنفرد مشروعات سكينة بهوية تصميمية مبتكرة وإتقان في التنفيذ، لتحقق جودة الحياة وتلبي تطلعات عملائنا.",
};

export default function ProjectsPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="مشروعات سكينة"
        title="مشروعات تعيد تعريف الفخامة"
        description="تنفرد مشروعات «سَكينة» بهوية تصميمية مبتكرة وإتقان في التنفيذ، نتجاوز المألوف لنقدم قيمة مضافة تحقق جودة الحياة وتلبي تطلعات عملائنا."
      />
      <section className="bg-ink px-6 py-16 md:py-24">
        <div className="mx-auto max-w-7xl">
          <ProjectsGrid />
        </div>
      </section>
    </PageShell>
  );
}
