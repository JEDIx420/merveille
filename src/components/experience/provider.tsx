"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { useSession } from "@/components/session";
import {
  Appearance,
  DEFAULT_APPEARANCE,
  CELEBRATIONS,
  Celebration,
  Effect,
} from "@/shared/experience";
import styles from "./experience.module.css";
import {
  nextCompletion,
  nextPreview,
  type CompletionFold,
} from "./fold-sequence";
import { useMobileViewport } from "../mobile-viewport";
import { PaperFlight } from "./paper-flight";
const CACHE = "merveille-appearance";
function valid(v: any): v is Appearance {
  return (
    !!v &&
    ["dark", "light", "system"].includes(v.theme) &&
    ["full", "reduced", "off"].includes(v.celebrations)
  );
}
function syncBrowserColor() {
  const canvas = getComputedStyle(document.documentElement).getPropertyValue("--ui-canvas").trim();
  if (canvas) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", canvas);
}
function apply(v: Appearance) {
  const theme =
    v.theme === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : v.theme;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.motion = v.celebrations;
  syncBrowserColor();
  try {
    localStorage.setItem(CACHE, JSON.stringify(v));
  } catch {}
}
type CompletedTask = {
  id: string;
  scope: "PERSONAL" | "PROJECT";
  title: string;
};
type ContextValue = {
  celebrateTask: (task: CompletedTask) => void;
  canLaunchPlane: () => boolean;
  celebrating: boolean;
  appearance: Appearance;
  save: (v: Appearance) => Promise<void>;
  notice: string;
  preview: (effect: Effect | "completion") => void;
};
const Context = createContext<ContextValue>({
  appearance: DEFAULT_APPEARANCE,
  save: async () => {},
  notice: "",
  preview: () => {},
  celebrateTask: () => {},
  canLaunchPlane: () => false,
  celebrating: false,
});
export const useAppearance = () => useContext(Context);
export function ExperienceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { principal } = useSession(),
    path = usePathname();
  useMobileViewport();
  const [appearance, setAppearance] = useState<Appearance>(DEFAULT_APPEARANCE),
    [notice, setNotice] = useState("");
  const [effect, setEffect] = useState<{
    kind: Effect;
    flight?: CompletionFold;
    label: string;
    project?: string;
    staticOnly: boolean;
    key: number;
    dialog?: HTMLDialogElement;
  } | null>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const prefs = useRef(appearance),
    session = useRef(0),
    completedCount = useRef(0),
    busy = useRef(false),
    served = useRef(0),
    lastParticle = useRef(0),
    saveVersion = useRef(0),
    prefsReady = useRef(false),
    saveQueue = useRef<Promise<void>>(Promise.resolve()),
    activeUntil = useRef(0);
  function update(v: Appearance) {
    prefs.current = v;
    setAppearance(v);
    apply(v);
  }
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(CACHE) || "null");
      if (valid(v)) update(v);
    } catch {}
    syncBrowserColor();
    const media = matchMedia("(prefers-color-scheme: dark)");
    const change = () => apply(prefs.current);
    media.addEventListener("change", change);
    const mobile = matchMedia("(max-width: 1023px)");
    mobile.addEventListener("change", syncBrowserColor);
    const reduce = () => {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches)
        setEffect(null);
    };
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener("change", reduce);
    const storage = (e: StorageEvent) => {
      if (e.key === CACHE && e.newValue) {
        try {
          const v = JSON.parse(e.newValue);
          if (valid(v)) {
            prefs.current = v;
            setAppearance(v);
            if (v.celebrations !== "full") setEffect(null);
            document.documentElement.dataset.motion = v.celebrations;
            document.documentElement.dataset.theme =
              v.theme === "system"
                ? media.matches
                  ? "dark"
                  : "light"
                : v.theme;
            syncBrowserColor();
          }
        } catch {}
      }
    };
    window.addEventListener("storage", storage);
    return () => {
      media.removeEventListener("change", change);
      mobile.removeEventListener("change", syncBrowserColor);
      motion.removeEventListener("change", reduce);
      window.removeEventListener("storage", storage);
    };
  }, []);
  useEffect(() => {
    prefsReady.current = false;
    completedCount.current = 0;
    served.current = 0;
    lastParticle.current = 0;
    activeUntil.current = 0;
    setEffect(null);
    if (!principal) return;
    const c = new AbortController(),
      version = saveVersion.current;
    fetch("/api/preferences/appearance", {
      cache: "no-store",
      signal: c.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => {
        if (!c.signal.aborted && valid(v) && version === saveVersion.current) update(v);
      })
      .catch(() => {}) // Retain the cached appearance on an interrupted connection.
      .finally(() => {
        if (c.signal.aborted) return;
        prefsReady.current = true;
        window.dispatchEvent(new Event("merveille:refresh-celebrations"));
      });
    return () => {
      session.current++;
      prefsReady.current = false;
      c.abort();
    };
  }, [principal?.id, principal?.orgId]);
  async function save(v: Appearance) {
    const version = ++saveVersion.current;
    update(v);
    setNotice("");
    setEffect(null);
    if (!principal) {
      setNotice("Saved on this browser.");
      return;
    }
    saveQueue.current = saveQueue.current.then(async () => {
      try {
        const r = await fetch("/api/preferences/appearance", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(v),
        });
        if (!r.ok) throw Error();
        if (version === saveVersion.current) setNotice("Appearance saved.");
      } catch {
        if (version === saveVersion.current)
          setNotice(
            "Applied on this browser. Could not sync to your account; try again.",
          );
      }
    });
    await saveQueue.current;
  }
  function show(
    kind: Effect,
    label: string,
    quiet = false,
    project?: string,
    preview = false,
    dialog?: HTMLDialogElement,
    flight?: CompletionFold | "rotate",
  ) {
    if (!preview && prefs.current.celebrations === "off") return;
    const staticOnly =
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      prefs.current.celebrations === "reduced";
    const particle = ["confetti", "fireworks", "sparkles", "trail"].includes(
      kind,
    );
    if (quiet) kind = "check";
    if (particle && !quiet && !staticOnly) {
      if (!preview && Date.now() - lastParticle.current < 30000) kind = "check";
      else lastParticle.current = Date.now();
    }
    activeUntil.current = Date.now() + 2300;
    setEffect({
      kind,
      label,
      project,
      staticOnly,
      dialog,
      flight:
        quiet || staticOnly
          ? undefined
          : flight === "rotate"
            ? nextCompletion()
            : flight,
      key: Date.now(),
    });
  }
  // Target a just-committed task directly. Normal discovery intentionally waits
  // for dialogs to close and may have older events ahead of this one.
  async function celebrateTask(task: CompletedTask) {
    if (
      !principal ||
      !prefsReady.current ||
      document.hidden ||
      prefs.current.celebrations === "off"
    )
      return;
    const current = session.current;
    const dialog =
      document.querySelector<HTMLDialogElement>("dialog[open]") ?? undefined;
    activeUntil.current = Date.now() + 2300;
    try {
      const response = await fetch("/api/celebrations/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId: task.id, scope: task.scope }),
      });
      if (
        !response.ok ||
        !((await response.json()) as { claimed: boolean }).claimed ||
        document.hidden ||
        session.current !== current
      )
        return;
      const count = completedCount.current++;
      const effects: Effect[] = ["confetti", "check", "trail"];
      show(
        effects[count % effects.length],
        CELEBRATIONS.task_completed.label,
        false,
        task.title,
        false,
        dialog?.open ? dialog : undefined,
        "rotate",
      );
    } catch {
      // A missed effect must never fail a committed change.
    }
  }
  useEffect(() => {
    if (!effect) return;
    let timer: ReturnType<typeof setTimeout>;
    const expire = () => {
      // Do not remove a dismissal control while someone is using its keyboard focus.
      if (
        document
          .querySelector("[data-celebration]")
          ?.contains(document.activeElement)
      ) {
        timer = setTimeout(expire, 1000);
        return;
      }
      setEffect(null);
    };
    timer = setTimeout(
      expire,
      effect.staticOnly || effect.flight
        ? 2200
        : effect.kind === "fireworks"
          ? 2200
          : effect.kind === "confetti"
            ? 1800
            : 1200,
    );
    return () => clearTimeout(timer);
  }, [effect]);
  useEffect(() => {
    if (!principal) return;
    let disposed = false,
      timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      if (
        disposed ||
        busy.current ||
        !prefsReady.current ||
        prefs.current.celebrations === "off" ||
        document.hidden ||
        document.querySelector("dialog[open]") ||
        document.activeElement?.matches("input,textarea,select")
      )
        return;
      if (Date.now() < activeUntil.current) {
        timer = setTimeout(refresh, activeUntil.current - Date.now() + 100);
        return;
      }
      busy.current = true;
      try {
        const match = path.match(/^\/projects\/([^/]+)/);
        const context = match
          ? "?projectId=" + encodeURIComponent(match[1])
          : "";
        if (
          !match &&
          !["/overview", "/waiting", "/finance", "/projects"].includes(path)
        )
          return;
        const r = await fetch("/api/celebrations" + context, {
          cache: "no-store",
        });
        if (!r.ok) return;
        const { events } = (await r.json()) as {
          events: Celebration[];
        };
        if (!Array.isArray(events)) return;
        for (const e of events as Celebration[]) {
          if (
            disposed ||
            document.hidden ||
            document.querySelector("dialog[open]") ||
            document.activeElement?.matches("input,textarea,select")
          )
            break;
          if (
            !CELEBRATIONS[e.kind] ||
            (e.actorId !== principal!.id && served.current >= 3)
          )
            continue;
          await import("./particles"); // Load the optional renderer before consuming the event.
          if (
            disposed ||
            document.hidden ||
            Date.now() < activeUntil.current ||
            (prefs.current.celebrations as string) === "off" ||
            document.querySelector("dialog[open]") ||
            document.activeElement?.matches("input,textarea,select")
          )
            break;
          const claim = await fetch("/api/celebrations/claim", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: e.id }),
          });
          if (
            !claim.ok ||
            !(
              (await claim.json()) as {
                claimed: boolean;
              }
            ).claimed
          )
            continue;
          if (disposed || document.hidden) break;
          const definition = CELEBRATIONS[e.kind];
          let kind: Effect = definition.effect;
          if (e.kind === "task_completed")
            kind = (["check", "trail", "confetti"] as Effect[])[
              (parseInt(e.id.slice(-2), 16) || 0) % 3
            ];
          show(kind, definition.label, e.quiet, e.projectName);
          if (e.actorId !== principal!.id) served.current++;
          // One at a time. Remaining events are offered on a later relevant visit.
          break;
        }
      } catch {
        /* Optional effects never change the business result. */
      } finally {
        busy.current = false;
      }
    }
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 700);
    };
    const visibility = () => {
      if (document.hidden) setEffect(null);
      else schedule();
    };
    schedule();
    window.addEventListener("merveille:refresh-celebrations", schedule);
    window.addEventListener("workspace:changed", schedule);
    window.addEventListener("focus", schedule);
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("close", schedule, true);
    document.addEventListener("focusout", schedule);
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener("merveille:refresh-celebrations", schedule);
      window.removeEventListener("workspace:changed", schedule);
      window.removeEventListener("focus", schedule);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("close", schedule, true);
      document.removeEventListener("focusout", schedule);
    };
  }, [path, principal?.id, principal?.orgId]);
  useEffect(() => {
    if (
      !effect ||
      effect.staticOnly ||
      !["confetti", "fireworks", "sparkles", "trail"].includes(effect.kind)
    )
      return;
    let stop: (() => void) | undefined,
      cancelled = false;
    import("./particles")
      .then((m) => {
        if (!cancelled && mark.current)
          stop = m.playParticles(effect.kind, mark.current, effect.dialog);
      })
      .catch(() => {
        /* The inline confirmation is still visible. */
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [effect]);
  return (
    <Context.Provider
      value={{
        appearance,
        celebrateTask,
        celebrating: !!effect,
        canLaunchPlane: () =>
          prefsReady.current &&
          prefs.current.celebrations === "full" &&
          !document.hidden &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches &&
          activeUntil.current <= Date.now(),
        save,
        notice,
        preview: (kind) =>
          show(
            kind === "completion" ? "confetti" : kind,
            "Celebration preview",
            false,
            undefined,
            true,
            undefined,
            kind === "completion" ? nextPreview() : undefined,
          ),
      }}
    >
      {children}
      {effect &&
        createPortal(
          <div
            data-celebration="true"
            data-celebration-effect={effect.kind}
            data-animated={!effect.staticOnly}
            key={effect.key}
            className={`${styles.celebration} ${effect.staticOnly ? "" : (styles[effect.kind] ?? "")}`}
            role="status"
            aria-live="polite"
          >
            {effect.flight && <PaperFlight fold={effect.flight} />}
            <span ref={mark} className={styles.mark} aria-hidden="true">
              <svg viewBox="0 0 40 40" focusable="false">
                {effect.kind === "blueprint" ? (
                  <path d="M7 7h26v26H7z M7 19h12v14 M19 7v12h14 M25 19v14" />
                ) : effect.kind === "sheet" ? (
                  <>
                    <path d="M11 5h14l6 6v24H11z M25 5v7h6 M16 18h10 M16 24h10 M16 29h6" />
                  </>
                ) : effect.kind === "seal" ? (
                  <>
                    <circle cx="20" cy="20" r="14" />
                    <path d="m12 20 5 5 11-12" />
                  </>
                ) : (
                  <>
                    <circle
                      className={styles.ring}
                      cx="20"
                      cy="20"
                      r="17"
                      pathLength={100}
                      transform="rotate(-90 20 20)"
                    />
                    <path
                      className={styles.tick}
                      pathLength={100}
                      d="m12 20 5.5 5.5L29 14"
                    />
                  </>
                )}
              </svg>
            </span>
            <div>
              <strong>{effect.label}</strong>
              {effect.project && <span>{effect.project}</span>}
            </div>
            <button
              type="button"
              aria-label="Dismiss celebration"
              onClick={() => setEffect(null)}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>,
          effect.dialog ?? document.body,
        )}
    </Context.Provider>
  );
}
