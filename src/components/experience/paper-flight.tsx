"use client";

import { useEffect, useId, useRef } from "react";
import s from "./flight.module.css";

import type { Fold } from "./fold-sequence";
import { Butterfly, Dart, Sailboat } from "./paper-models";

const paths = {
  jade: "M20 211 C169 189 121 53 302 110 S484 190 621 30",
  saffron: "M24 205 C156 213 206 77 358 106 S489 129 616 33",
  butterfly: "M18 196 C85 56 153 230 237 132 S370 65 434 113 S551 178 622 26",
  sail: "M8 178 Q87 122 162 159 T322 156 T478 163 T628 145",
  dart: "M18 212 C170 191 142 115 267 120 S390 198 491 116 L620 14",
  plane: "M18 211 C180 173 131 37 317 96 S506 136 610 18",
};
const duration = {
  jade: 1840,
  saffron: 1680,
  plane: 1130,
  dart: 1250,
  butterfly: 1940,
  sail: 2010,
};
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
  const plane = fold === "plane" || fold === "dart";
  const gradient = `url(#${id})`;
  useEffect(() => {
    const svg = ref.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches || document.hidden) return;
    const model = svg.querySelector<SVGGElement>("[data-model]")!;
    const near = svg.querySelector<SVGGElement>("[data-near]");
    const far = svg.querySelector<SVGGElement>("[data-far]");
    const front = svg.querySelector<SVGGElement>("[data-front-wing]");
    const back = svg.querySelector<SVGGElement>("[data-back-wing]");
    const flag = svg.querySelector<SVGPathElement>("[data-flag]");
    const wake = svg.querySelector<SVGGElement>("[data-ripple]");
    const line = svg.querySelector<SVGPathElement>("path[data-route]")!;
    const length = line.getTotalLength();
    // Preserve the silhouette and glints when the route scales down on phones.
    const magnification = svg.getBoundingClientRect().width < 480 ? 1.23 : 1;
    const glints = Array.from(
      svg.querySelectorAll<SVGPathElement>("[data-glint]"),
      (star, i) => {
        const at = 0.14 + i * 0.16;
        const pos = line.getPointAtLength(at * length);
        return { star, at, x: pos.x, y: pos.y + (i % 2 ? 16 : -14) };
      },
    );
    // On a scrolled phone the receipt may touch the top edge. Keep the
    // flight in view without moving the editor, focus or scroll position.
    const viewport = window.visualViewport;
    const header = document.querySelector("[data-mobile-bar]");
    const dock = document.querySelector('[data-tour="quick-access"]');
    const placePlane = () => {
      const anchor = svg.parentElement;
      if (!anchor) return;
      const { top, bottom } = anchor.getBoundingClientRect();
      const height = svg.getBoundingClientRect().height;
      const origin = viewport?.offsetTop ?? 0;
      const ceiling = Math.max(origin, header?.getBoundingClientRect().bottom ?? 0) + 8;
      const floor = Math.min(
        origin + (viewport?.height ?? innerHeight),
        dock?.getBoundingClientRect().top || innerHeight,
      ) - 8;
      const above = top - height + 12;
      const preferred = above >= ceiling ? above : bottom;
      const y = Math.max(ceiling, Math.min(floor - height, preferred));
      svg.style.bottom = "auto";
      svg.style.top = (y - top) + "px";
    };
    if (plane) {
      placePlane();
      window.addEventListener("scroll", placePlane, true);
      viewport?.addEventListener("resize", placePlane);
      window.addEventListener("resize", placePlane);
    }
    const start = performance.now();
    let frame = 0;
    function stop() {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", placePlane, true);
      viewport?.removeEventListener("resize", placePlane);
      window.removeEventListener("resize", placePlane);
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
      const size = (0.38 + 0.75 * envelope) * magnification;
      let bob = 0;
      let turn = pitch * 45;
      if (fold === "butterfly") {
        // View from above. A closing wing presents a smaller projected area.
        const sweep = Math.sin(phase * 1.9);
        const span = 0.69 + sweep * 0.31;
        bob = -5 * sweep;
        turn = 33 * pitch + 8 * lift;
        front?.setAttribute(
          "transform",
          `matrix(1 0 ${0.13 * sweep} ${-span} 0 0)`,
        );
        back?.setAttribute(
          "transform",
          `matrix(1 0 ${0.11 * sweep} ${span} 0 0)`,
        );
      } else if (fold === "sail") {
        // Keep the keel on the swell. The pennant responds faster than the hull.
        turn = pitch * 18 + 2.5 * lift;
        flag?.setAttribute("transform", `skewY(${9 * Math.sin(phase * 2.2)})`);
        wake?.setAttribute(
          "transform",
          `translate(${-6 * lift} ${2 * Math.sin(phase)})`,
        );
      } else if (!plane) {
        bob = 4 * lift;
        turn = pitch * 28;
        near?.setAttribute("transform", wing(0.55 + lift * 0.92, false));
        far?.setAttribute(
          "transform",
          wing(0.55 + Math.cos(phase + 0.15) * 0.92, true),
        );
      }
      model.setAttribute(
        "transform",
        `translate(${pos.x} ${pos.y + bob}) rotate(${turn}) scale(${size})`,
      );
      const end = Math.max(0, p - 0.056 * size);
      const begin = Math.max(0, p - 0.45);
      line.setAttribute("stroke-dasharray", `0 ${begin} ${end - begin} 1`);
      for (const { star, at, x, y } of glints) {
        const scale = Math.sin(Math.PI * clamp((p - at - 0.065) / 0.23));
        star.setAttribute("transform", `translate(${x} ${y}) scale(${scale * magnification})`);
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
      data-creation={plane || undefined}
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
            fill={i % 2 ? "var(--ink)" : "var(--glint, #f6b951)"}
            d="M0-9Q1-1 7 0Q1 1 0 9Q-1 1-7 0Q-1-1 0-9Z"
          />
        ))}
      <g data-model strokeWidth=".65" strokeLinejoin="round" stroke="#ffffff44">
        {fold === "butterfly" ? (
          <Butterfly gradient={gradient} />
        ) : fold === "sail" ? (
          <Sailboat gradient={gradient} />
        ) : fold === "dart" ? (
          <Dart gradient={gradient} />
        ) : plane ? (
          <>
            <path fill="var(--shade)" d="M-29 1L-15 37 69-10z" />
            <path fill="var(--middle)" d="M-15 37L-9 7 69-10z" />
            <path fill={gradient} d="M-59-30L69-10 -29 1z" />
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
            <path d="M7 17L19-8 50-27 36-9z" fill={gradient} />
            <path d="M7 17L49-26 36-9z" fill="var(--middle)" />
            <path d="M33-17L49-28 57-18 40-17z" fill="var(--paper)" />
            <path d="M50-27L73-17 57-18z" fill="#ffc062" />
            <circle cx="49" cy="-22" r="1.5" stroke="none" fill="#153539" />
            <g data-near>
              <path d="M10 1L-64-70 -40-12 -27 3z" fill={gradient} />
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
