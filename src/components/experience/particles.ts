import type { Effect } from "@/shared/experience";

/** Keep routine completions anchored to the checkmark, including inside task dialogs. */
function drawAccent(
  ctx: CanvasRenderingContext2D,
  kind: "trail" | "confetti",
  palette: string[],
  t: number,
) {
  const turn = Math.PI * 2;
  ctx.lineCap = "round";
  if (kind === "trail") {
    // Two fine arcs follow the same clockwise path as the SVG check ring.
    for (let i = 0; i < 2; i++) {
      const head = turn * (1 - (1 - t) ** 3) - Math.PI / 2 + i * Math.PI;
      ctx.globalAlpha = Math.sin(Math.PI * t) * 0.9;
      ctx.strokeStyle = palette[i];
      ctx.lineWidth = i === 0 ? 1.7 : 1;
      ctx.beginPath();
      ctx.arc(60, 60, 23 + i * 3, head - (1 - t) * 2.4, head);
      ctx.stroke();
    }
    return;
  }

  // A fan of tapered gold and jade flecks. The lower right stays clear of the task title.
  const count = innerWidth < 600 ? 10 : 16;
  for (let i = 0; i < count; i++) {
    const angle = Math.PI * (0.52 + (1.22 * i) / (count - 1));
    const progress = Math.max(0, Math.min(1, (t - (i % 4) * 0.045) * 1.16));
    const eased = 1 - (1 - progress) ** 3;
    const distance = 19 + (12 + ((i * 7) % 23)) * eased;
    const size =
      (i % 4 === 1 ? 4.1 : 2.8) * Math.sin(Math.PI * Math.sqrt(progress));
    ctx.save();
    ctx.translate(
      60 + Math.cos(angle) * distance,
      60 + Math.sin(angle) * distance + 5 * progress * progress,
    );
    ctx.rotate(angle + eased * 0.36);
    ctx.globalAlpha = Math.min(1, progress * 12) * (1 - progress * progress);
    ctx.fillStyle = palette[i % palette.length];
    ctx.beginPath();
    if (i % 4 === 1) {
      ctx.moveTo(-size, 0);
      ctx.quadraticCurveTo(0, 0, 0, -size);
      ctx.quadraticCurveTo(0, 0, size, 0);
      ctx.quadraticCurveTo(0, 0, 0, size);
      ctx.quadraticCurveTo(0, 0, -size, 0);
    } else {
      ctx.ellipse(0, 0, size, size * 0.34, 0, 0, turn);
    }
    ctx.fill();
    ctx.restore();
  }
}

/** Ephemeral canvas, with no network calls, audio or business state. */
export function playParticles(
  kind: Effect,
  mark: HTMLElement,
  dialog?: HTMLDialogElement,
) {
  const compact = kind === "trail" || kind === "confetti";
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const w = compact ? 120 : innerWidth;
  const h = compact ? 120 : innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  Object.assign(canvas.style, {
    position: compact ? "absolute" : "fixed",
    width: w + "px",
    height: h + "px",
    left: compact ? "50%" : "0",
    top: compact ? "50%" : "0",
    transform: compact ? "translate(-50%,-50%)" : "none",
    pointerEvents: "none",
    zIndex: 90,
  });
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  (compact ? mark : (dialog ?? document.body)).appendChild(canvas);
  ctx.scale(dpr, dpr);
  const styles = getComputedStyle(mark);
  const palette = [
    "--ui-warning",
    "--studio-teal",
    "--ui-success",
    "--ui-text-secondary",
  ].map((token) => styles.getPropertyValue(token).trim());
  const duration = kind === "fireworks" ? 2100 : compact ? 1100 : 950;
  const start = performance.now();
  let frame = 0;
  function stop() {
    cancelAnimationFrame(frame);
    canvas.remove();
    document.removeEventListener("visibilitychange", visibility);
  }
  function visibility() {
    if (document.hidden) stop();
  }
  document.addEventListener("visibilitychange", visibility);
  function draw(now: number) {
    const t = Math.max(0, (now - start) / duration);
    if (t >= 1 || !canvas.isConnected) return stop();
    ctx!.clearRect(0, 0, w, h);
    if (kind === "trail" || kind === "confetti") {
      drawAccent(ctx!, kind, palette, t);
    } else {
      const count = w < 600 ? 40 : 72;
      const fireworks = kind === "fireworks";
      for (let i = 0; i < count; i++) {
        const angle = i * 2.4;
        const speed = 40 + ((i * 17) % 100);
        const x = w * (fireworks ? (i % 2 ? 0.32 : 0.68) : 0.5);
        const y = h * (fireworks ? 0.32 : 0.75);
        const distance = speed * (1 - (1 - t) ** 2) * (fireworks ? 1.6 : 1);
        ctx!.globalAlpha = 1 - t;
        ctx!.fillStyle = palette[i % palette.length];
        ctx!.beginPath();
        ctx!.arc(
          x + Math.cos(angle) * distance,
          y + Math.sin(angle) * distance + (fireworks ? t * t * 65 : -t * 85),
          (1 + (i % 3)) * (1 - t),
          0,
          Math.PI * 2,
        );
        ctx!.fill();
      }
    }
    frame = requestAnimationFrame(draw);
  }
  draw(start + 16);
  return stop;
}
