"use client";

import { useEffect, useId, useRef } from "react";
import s from "./flight.module.css";

export type Fold = "jade" | "saffron" | "plane";
const paths = {
  jade: "M20 211 C169 189 121 53 302 110 S484 190 621 30",
  saffron: "M24 205 C156 213 206 77 358 106 S489 129 616 33",
  plane: "M18 211 C180 173 131 37 317 96 S506 136 610 18",
};
const duration = { jade: 1840, saffron: 1680, plane: 1130 };
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** A point on the fold lies on the wing hinge. The wing rotates around that
 * axis, with a different projection for the front and back sheets. */
function wing(angle: number, far: boolean) {
  const height = Math.sin(angle),
    depth = Math.cos(angle);
  const x = far ? 0.26 : -0.3;
  const y = far ? 0.28 : -0.15;
  return `matrix(1 0 ${x * depth} ${height + y * depth} 0 0)`;
}

export function PaperFlight({ fold }: { fold: Fold }) {
  const ref = useRef<SVGSVGElement>(null);
  const id = useId();
  const plane = fold === "plane";
  useEffect(() => {
    const svg = ref.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches || document.hidden) return;
    const model = svg.querySelector<SVGGElement>("[data-model]")!;
    const near = svg.querySelector<SVGGElement>("[data-near]");
    const far = svg.querySelector<SVGGElement>("[data-far]");
    const line = svg.querySelector<SVGPathElement>("path[data-route]")!;
    const length = line.getTotalLength();
    const glints = Array.from(
      svg.querySelectorAll<SVGPathElement>("[data-glint]"),
      (star, i) => {
        const at = 0.14 + i * 0.16;
        const pos = line.getPointAtLength(at * length);
        return { star, at, x: pos.x, y: pos.y + (i % 2 ? 16 : -14) };
      },
    );
    const start = performance.now();
    let frame = 0;
    function stop() {
      cancelAnimationFrame(frame);
      svg.style.visibility = "hidden";
      document.removeEventListener("visibilitychange", stop);
      motion.removeEventListener("change", stop);
    }
    function draw(now: number) {
      const t = clamp((now - start) / duration[fold]);
      if (t >= 1 || !svg.isConnected) return stop();
      // Enter at speed, glide past the crest and accelerate out of frame.
      const p = t + Math.sin(t * 2 * Math.PI) * 0.082;
      const pos = line.getPointAtLength(p * length);
      const ahead = line.getPointAtLength(p * length + 6);
      const pitch = Math.atan2(ahead.y - pos.y, ahead.x - pos.x);
      const phase = p * Math.PI * 4 + t * Math.PI * 1.6;
      const lift = Math.cos(phase);
      const envelope = Math.sin(t * Math.PI);
      const size = 0.38 + 0.75 * envelope;
      model.setAttribute(
        "transform",
        `translate(${pos.x} ${pos.y + (plane ? 0 : 4 * lift)}) rotate(${pitch * (plane ? 45 : 28)}) scale(${size})`,
      );
      near?.setAttribute("transform", wing(0.55 + lift * 0.92, false));
      far?.setAttribute(
        "transform",
        wing(0.55 + Math.cos(phase + 0.15) * 0.92, true),
      );
      const end = Math.max(0, p - 0.056 * size);
      const begin = Math.max(0, p - 0.45);
      line.setAttribute("stroke-dasharray", `0 ${begin} ${end - begin} 1`);
      for (const { star, at, x, y } of glints) {
        const scale = Math.sin(Math.PI * clamp((p - at - 0.065) / 0.23));
        star.setAttribute("transform", `translate(${x} ${y}) scale(${scale})`);
      }
      svg.style.opacity = String(clamp(t * 8) * clamp((1 - t) * 6));
      frame = requestAnimationFrame(draw);
    }
    svg.style.visibility = "visible";
    motion.addEventListener("change", stop);
    document.addEventListener("visibilitychange", stop);
    frame = requestAnimationFrame(draw);
    return stop;
  }, [fold]);

  return (
    <svg
      className={s.flight}
      ref={ref}
      data-flight={fold}
      viewBox="0 0 640 240"
      focusable="false"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0.9" y1="0" y2="1">
          <stop stopColor="var(--paper)" />
          <stop offset=".78" stopColor="var(--light)" />
          <stop offset="1" stopColor="var(--middle)" />
        </linearGradient>
      </defs>
      <path
        data-route
        pathLength="1"
        d={paths[fold]}
        fill="none"
        stroke="var(--ink)"
        strokeWidth="1.5"
        strokeOpacity=".75"
      />
      {!plane &&
        [0, 1, 2, 3, 4].map((i) => (
          <path
            key={i}
            data-glint
            fill={i % 2 ? "var(--ink)" : "#f6b951"}
            d="M0-9Q1-1 7 0Q1 1 0 9Q-1 1-7 0Q-1-1 0-9Z"
          />
        ))}
      <g data-model strokeWidth=".65" strokeLinejoin="round" stroke="#ffffff44">
        {plane ? (
          <>
            <path fill="var(--shade)" d="M-29 1L-15 37 69-10z" />
            <path fill="var(--middle)" d="M-15 37L-9 7 69-10z" />
            <path fill={`url(#${id})`} d="M-59-30L69-10 -29 1z" />
            <path fill="var(--light)" d="M-9 7L69-10 14 31z" />
            <path fill="var(--paper)" d="M-59-30L69-10 -45-25z" />
          </>
        ) : (
          <>
            {/* Distant wing and the long, split tail. */}
            <g data-far>
              <path d="M-20 2L21-69 12-19 7 1z" fill="var(--middle)" />
              <path d="M9 0L21-69 -6 1z" fill="var(--shade)" />
              <path d="M-20 2L21-69 -11-3z" fill="var(--light)" />
            </g>
            <path d="M-12 12L-75 3 -31 0 -3-4z" fill="var(--light)" />
            <path d="M-10 10L-64 22 -26 5 -9-2z" fill="var(--middle)" />
            {/* The pleat runs from the tail through the breast. */}
            <path d="M-39 0L20-4 7 17 -20 11z" fill="var(--middle)" />
            <path d="M-39 0L7 17 -20 11z" fill="var(--shade)" />
            <path d="M7 17L19-8 50-27 36-9z" fill={`url(#${id})`} />
            <path d="M7 17L49-26 36-9z" fill="var(--middle)" />
            <path d="M33-17L49-28 57-18 40-17z" fill="var(--paper)" />
            <path d="M50-27L73-17 57-18z" fill="#ffc062" />
            <circle cx="49" cy="-22" r="1.5" stroke="none" fill="#153539" />
            <g data-near>
              <path d="M10 1L-64-70 -40-12 -27 3z" fill={`url(#${id})`} />
              <path d="M10 1L-64-70 -33-15z" fill="var(--light)" />
              <path d="M10 1L-33-15 -27 3z" fill="var(--middle)" />
              <path
                d="M-40-12L-64-70 -33-15 -27 3z"
                fill="var(--shade)"
                opacity=".7"
              />
              <path d="M-64-70L10 1 -8-11z" fill="var(--paper)" />
            </g>
          </>
        )}
      </g>
    </svg>
  );
}
