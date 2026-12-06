import { Contact } from "@/components/Contact";
import { Hero } from "@/components/Hero";
import { Intro } from "@/components/Intro";
import { Partners } from "@/components/Partners";
import { Projects } from "@/components/Projects";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { WhySakinah } from "@/components/WhySakinah";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <Intro />
        <Projects />
        <WhySakinah />
        <Partners />
        <Contact />
      </main>
      <SiteFooter />
    </>
  );
}
