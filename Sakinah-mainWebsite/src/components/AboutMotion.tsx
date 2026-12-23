/** Living gold field behind the full About page. Decorative only. */
export function AboutMotion() {
  return (
    <div className="about-page-stage pointer-events-none" aria-hidden>
      <span className="about-page-orb about-page-orb-a" />
      <span className="about-page-orb about-page-orb-b" />
      <span className="about-page-orb about-page-orb-c" />
      <span className="about-page-grid" />
      <span className="about-page-rings" />
      <span className="about-page-beam" />
    </div>
  );
}
