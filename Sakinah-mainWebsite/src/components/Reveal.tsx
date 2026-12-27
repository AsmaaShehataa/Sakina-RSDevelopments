"use client";

import {
  Children,
  cloneElement,
  forwardRef,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";

type RevealProps = {
  children: ReactNode;
  className?: string;
  /** Extra delay before the animation starts (ms). */
  delay?: number;
  /** Stagger delay between direct children when `stagger` is true (ms). */
  staggerMs?: number;
  /** Animate each direct child in sequence. */
  stagger?: boolean;
  /** Intersection root margin — how early the reveal fires. */
  offset?: string;
  as?: "div" | "section" | "ul" | "li" | "article" | "header";
};

/**
 * Salient-style scroll reveal: fade + rise from bottom when the block enters view.
 * Mirrors live site `data-animation="reveal-from-bottom"` + stagger.
 */
function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) return;
  if (typeof ref === "function") ref(value);
  else ref.current = value;
}

export const Reveal = forwardRef<HTMLElement, RevealProps & HTMLAttributes<HTMLElement>>(function Reveal({
  children,
  className = "",
  delay = 0,
  staggerMs = 90,
  stagger = false,
  offset = "0px 0px -8% 0px",
  as: Tag = "div",
  ...rest
}, forwardedRef) {
  const ref = useRef<HTMLElement | null>(null);
  const setRefs = (node: HTMLElement | null) => {
    ref.current = node;
    assignRef(forwardedRef, node);
  };
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    // Reduced motion: globals.css already forces `.reveal` fully visible, so skip
    // the observer (avoids a synchronous setState inside the effect).
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { root: null, rootMargin: offset, threshold: 0.12 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [offset]);

  const baseClass = `reveal ${visible ? "is-visible" : ""} ${className}`.trim();

  if (stagger) {
    return (
      <Tag
        {...rest}
        ref={setRefs as never}
        className={baseClass}
        style={{ "--reveal-delay": `${delay}ms` } as CSSProperties}
      >
        {Children.map(children, (child, index) => {
          if (!isValidElement(child)) return child;
          const el = child as ReactElement<{ className?: string; style?: CSSProperties }>;
          return cloneElement(el, {
            className: `reveal-child ${el.props.className ?? ""}`.trim(),
            style: {
              ...el.props.style,
              "--reveal-delay": `${delay + index * staggerMs}ms`,
            } as CSSProperties,
          });
        })}
      </Tag>
    );
  }

  return (
    <Tag
      {...rest}
      ref={setRefs as never}
      className={baseClass}
      style={{ "--reveal-delay": `${delay}ms` } as CSSProperties}
    >
      {children}
    </Tag>
  );
});
