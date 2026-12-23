/**
 * Saqeefah `.av-projects .owl-dots` pagination:
 * 40×8px sharp rectangles, flush (no gap) — active solid, rest muted.
 */
export function SliderBars({
  count,
  active,
  onSelect,
  label,
  /** Dark section (home projects) → white active; light section → black active. */
  tone = "light",
}: {
  count: number;
  active: number;
  onSelect: (index: number) => void;
  label: string;
  tone?: "light" | "dark";
}) {
  if (count <= 1) return null;

  const activeClass = tone === "dark" ? "bg-white" : "bg-black";
  const idleClass =
    tone === "dark" ? "bg-[#bbbbbb]/55 hover:bg-[#bbbbbb]/80" : "bg-[#bbbbbb] hover:bg-[#999999]";

  return (
    <div className="flex items-center" role="tablist" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          role="tab"
          aria-selected={i === active}
          aria-label={`${i + 1} / ${count}`}
          onClick={() => onSelect(i)}
          className={`h-2 w-10 shrink-0 transition-colors ${
            i === active ? activeClass : idleClass
          }`}
        />
      ))}
    </div>
  );
}
