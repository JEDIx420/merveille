"use client";
import { useEffect, useRef, type ComponentPropsWithoutRef } from "react";

/** Only fade edges where there are more controls to scroll into view. */
export function ScrollStrip({
  children,
  ...props
}: ComponentPropsWithoutRef<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    function update() {
      el.toggleAttribute("data-left-edge", el.scrollLeft > 1);
      el.toggleAttribute(
        "data-right-edge",
        el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      );
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    el.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [children]);
  return (
    <div {...props} ref={ref} data-scroll-strip="">
      {children}
    </div>
  );
}
