"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  ChevronLeft,
  Compass,
  MessageCircleQuestion,
  RotateCcw,
  X,
} from "lucide-react";
import type { UserPrincipal } from "@/server/auth/principal";
import { answerQuestion } from "@/shared/guide-search";
import { chapterFor, isInternal, type Step } from "./tours";
import s from "./panel.module.css";

type Props = {
  user: UserPrincipal;
  path: string;
  mode: "ask" | "tour";
  onClose: () => void;
  onTour: () => void;
};
function locate(selector: string) {
  const query = /^[a-z-]+$/.test(selector)
    ? '[data-tour="' + selector + '"]'
    : selector;
  return Array.from(document.querySelectorAll<HTMLElement>(query)).find(
    (el) =>
      el.getClientRects().length &&
      el.offsetHeight > 0 &&
      el.offsetWidth > 0 &&
      getComputedStyle(el).visibility === "visible",
  );
}

function GuidedSteps({ user, path, onClose }: Props) {
  const chapter = chapterFor(path, user);
  const [steps, setSteps] = useState<Step[]>([]);
  const [index, setIndex] = useState(0);
  const spot = useRef<HTMLDivElement>(null),
    card = useRef<HTMLDivElement>(null);
  const last = index === steps.length - 1;
  useEffect(() => {
    const start = window.scrollY;
    // Keep horizontal positions (Inbox tabs, project tables) intact on exit.
    const scrollers = Array.from(
      document.querySelectorAll<HTMLElement>("main *"),
    )
      .filter((el) => el.scrollWidth > el.clientWidth && el.clientWidth > 0)
      .map((el) => ({ el, left: el.scrollLeft }));
    const main = document.querySelector("main")!;
    const collect = () => {
      const visible = chapter.steps.filter(([selector]) => locate(selector));
      if (!visible.length)
        visible.push([
          "main#main-content",
          chapter.title,
          "This page is still loading or unavailable. Check your connection and project access, then open Tour again once the page is ready.",
        ]);
      if (visible.length === 1)
        visible.push([
          '[title="Take a tour of this page"]',
          "Explore the guide",
          "Choose Read guide for detailed instructions. As more tools appear here, you can return to Tour to see how to use them.",
        ]);
      visible.push([
        '[data-tour="ask"]',
        "Help is always nearby",
        "Choose Ask help for a quick answer here. Open Help & guides for the full library and tours of other sections.",
      ]);
      setSteps(visible);
    };
    let timer: number;
    const wait = () => {
      if (!main.querySelector('[data-skeleton],[aria-busy="true"]')) {
        observer.disconnect();
        clearTimeout(timer);
        collect();
      }
    };
    const observer = new MutationObserver(wait);
    observer.observe(main, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-busy"],
    });
    timer = window.setTimeout(() => {
      observer.disconnect();
      collect();
    }, 4200);
    wait();
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      if (window.location.pathname === path) {
        for (const { el, left } of scrollers) el.scrollLeft = left;
        window.scrollTo({ top: start, behavior: "instant" });
      }
    };
  }, [path]);
  useLayoutEffect(() => {
    if (!steps.length) return;
    const frame = spot.current!,
      note = card.current!;
    if (
      !note.contains(document.activeElement) ||
      document.activeElement?.matches("button:disabled")
    )
      note
        .querySelector<HTMLElement>("footer button:last-child")
        ?.focus({ preventScroll: true });
    const place = () => {
      const el = locate(steps[index][0]);
      const w = innerWidth,
        h = innerHeight;
      const rect = el?.getBoundingClientRect();
      const usable =
        rect &&
        rect.bottom > 0 &&
        rect.top < h &&
        rect.left < w &&
        rect.right > 0;
      const top = usable ? Math.max(4, rect.top - 5) : h / 2;
      const left = usable ? Math.max(4, rect.left - 5) : w / 2;
      const width = usable ? Math.min(w - 4, rect.right + 5) - left : 0;
      const height = usable ? Math.min(h - 4, rect.bottom + 5) - top : 0;
      Object.assign(frame.style, {
        top: top + "px",
        left: left + "px",
        width: width + "px",
        height: height + "px",
      });
      const ch = note.offsetHeight,
        cw = note.offsetWidth;
      const anchor = Math.min(
        w - cw - 12,
        Math.max(12, left + width / 2 - cw / 2),
      );
      let x = anchor,
        y = top + height + 14;
      if (!usable) y = (h - ch) / 2;
      else if (y + ch > h - 12) {
        if (top > ch + 26) y = top - ch - 14;
        else if (left + width + cw + 28 < w || left > cw + 28) {
          x = left > cw + 28 ? left - cw - 14 : left + width + 14;
          y = top + height / 2 - ch / 2;
        } else y = top + height / 2 < h / 2 ? h - ch - 12 : 12;
      }
      Object.assign(note.style, {
        left: x + "px",
        top: Math.max(12, Math.min(h - ch - 12, y)) + "px",
      });
    };
    const target = locate(steps[index][0]);
    target?.scrollIntoView({
      block: "center",
      inline: "nearest",
      behavior: "instant",
    });
    place();
    const observer = new ResizeObserver(place);
    if (target) observer.observe(target);
    observer.observe(note);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [index, steps]);
  if (!steps.length)
    return (
      <div className={s.wait}>
        <span role="status">Finding this page’s controls…</span>
        <button onClick={onClose}>Close</button>
      </div>
    );
  const [, title, body] = steps[index];
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          setIndex((i) =>
            Math.max(
              0,
              Math.min(steps.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)),
            ),
          );
        }
      }}
    >
      <div className={s.spot} ref={spot} aria-hidden />
      <div className={s.card} ref={card}>
        <header>
          <Compass size={18} aria-hidden />
          <strong>{chapter.title}</strong>
          <span>
            {index + 1} / {steps.length}
          </span>
          <button aria-label="End tour" onClick={onClose}>
            <X size={17} />
          </button>
        </header>
        <div className={s.track} aria-hidden>
          {steps.map((_, i) => (
            <i key={i} data-lit={i <= index} />
          ))}
        </div>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          key={title}
          className={s.lesson}
        >
          <span className="sr-only">
            Step {index + 1} of {steps.length}.
          </span>
          <h2>{title}</h2>
          <p>{body}</p>
        </div>
        <footer>
          <button disabled={!index} onClick={() => setIndex(index - 1)}>
            <ChevronLeft size={15} aria-hidden />
            Back
          </button>
          {last ? (
            <Link href="/help#guided-tours" onClick={onClose}>
              All tours
            </Link>
          ) : (
            <Link href={"/help#" + chapter.guide} onClick={onClose}>
              Read guide
            </Link>
          )}
          <button
            className={s.next}
            onClick={() => (last ? onClose() : setIndex(index + 1))}
          >
            {last ? "Finish" : "Next"}
            {last ? (
              <Check size={15} aria-hidden />
            ) : (
              <ArrowRight size={15} aria-hidden />
            )}
          </button>
        </footer>
      </div>
    </div>
  );
}

const suggestions: Record<string, string[]> = {
  "/waiting": [
    "Why does my task say unassigned?",
    "How do I cancel a task?",
    "How can I restore a task?",
  ],
  "/notifications": [
    "How do I post without a project?",
    "Who can publish an announcement?",
    "What does Mark read do?",
  ],
  "/insights": [
    "What is Work insights?",
    "Why is my assignment pending?",
    "What blocks a task?",
  ],
  "/automations": [
    "How do I run a routine?",
    "What does Test rule do?",
    "How do I create private tasks?",
  ],
  "/projects": [
    "How do I create a project?",
    "Where are the released deliverables?",
    "How do I plan dependencies?",
  ],
};
function Questions({ user, path, onTour, onClose }: Props) {
  const chapter = chapterFor(path, user);
  function follow(e: React.MouseEvent<HTMLAnchorElement>) {
    const hash = e.currentTarget.hash;
    if (path === "/help" && hash) {
      e.preventDefault();
      if (location.hash === hash)
        document.getElementById(hash.slice(1))?.scrollIntoView();
      else location.hash = hash;
    }
    onClose();
  }
  const [question, setQuestion] = useState("");
  const [thread, setThread] = useState<
    { question: string; answer: ReturnType<typeof answerQuestion> }[]
  >([]);
  const input = useRef<HTMLInputElement>(null),
    log = useRef<HTMLDivElement>(null),
    latestAnswer = useRef<HTMLDivElement>(null);
  const prompts = !isInternal(user)
    ? [
        "Where are my deliverables?",
        "How can I download files?",
        "How do I change my profile?",
      ]
    : suggestions[path] || [
        "How do I post a team announcement?",
        "Why is my task awaiting confirmation?",
        "How do I turn off celebrations?",
      ];
  function ask(text: string) {
    const query = text.trim();
    if (!query) return;
    setThread((old) => [
      ...old.slice(-11),
      { question: query, answer: answerQuestion(query) },
    ]);
    setQuestion("");
    if (!matchMedia("(pointer: coarse)").matches)
      input.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    const area = log.current;
    const answer = latestAnswer.current;
    if (!area || !answer) return;
    // In a short keyboard viewport the last line can be a full screen past
    // the beginning of the reply. Scroll just the conversation, not the page.
    area.scrollTop += answer.getBoundingClientRect().top - area.getBoundingClientRect().top - 8;
  }, [thread]);
  return (
    <div className={s.chat}>
      <header>
        <MessageCircleQuestion size={19} aria-hidden />
        <strong>Ask help</strong>
        {thread.length > 0 && (
          <button
            aria-label="Clear conversation"
            onClick={() => {
              setThread([]);
              input.current?.focus();
            }}
          >
            <RotateCcw size={16} />
          </button>
        )}
        <button aria-label="Close help" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <nav>
        <button onClick={onTour}>
          <Compass size={16} aria-hidden />
          Tour this page
        </button>
        <Link onClick={follow} href={"/help#" + chapter.guide}>
          <BookOpen size={16} aria-hidden />
          Read the guide
        </Link>
      </nav>
      <div className={s.messages} ref={log}>
        {!thread.length && (
          <>
            <div className={s.welcome}>
              <Compass size={28} aria-hidden />
              <h2>How can I help?</h2>
              <p>
                Ask about {chapter.title} or any other part of this workspace.
                Answers come from your workspace guides.
              </p>
            </div>
            {prompts.map((p) => (
              <button className={s.prompt} onClick={() => ask(p)} key={p}>
                {p}
                <ArrowRight size={15} aria-hidden />
              </button>
            ))}
          </>
        )}
        <div role="log" aria-live="polite" aria-label="Help answers">
          {thread.map(({ question: q, answer: a }, i) => (
            <div key={i} className={s.exchange}>
              <p>{q}</p>
              <div ref={i === thread.length - 1 ? latestAnswer : undefined}>
                {a ? (
                  <>
                    <p>{a.text}</p>
                    <Link href={"/help#" + a.article.id} onClick={follow}>
                      {a.article.title}
                      <ArrowRight size={14} aria-hidden />
                    </Link>
                  </>
                ) : (
                  <>
                    <p>
                      I couldn’t find a reliable answer. Try a short phrase like
                      “restore task” or “deliverable revision”. For a specific
                      record, check with your project manager.
                    </p>
                    <Link href="/help" onClick={onClose}>
                      Browse all guides <ArrowRight size={14} aria-hidden />
                    </Link>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <div>
          <input
            enterKeyHint="send"
            autoComplete="off"
            ref={input}
            aria-label="Ask a question"
            maxLength={320}
            placeholder="How do I…"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <button
            className={s.next}
            disabled={!question.trim()}
            aria-label="Ask question"
          >
            <ArrowUp size={18} />
          </button>
        </div>
        <small>
          Questions stay on this device and clear when you close Help.
        </small>
      </form>
    </div>
  );
}
export default function GuidePanel(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement as HTMLElement;
    dialog.showModal();
    // Leave the suggested questions in view until a touch user starts typing.
    if (props.mode === "ask" && !matchMedia("(pointer: coarse)").matches)
      dialog.querySelector("input")?.focus();
    return () => {
      dialog.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={props.mode === "ask" ? s.drawer : s.tour}
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
      onClick={(e) => {
        if (props.mode === "ask" && e.target === e.currentTarget)
          props.onClose();
      }}
      aria-label={props.mode === "ask" ? "Ask help" : "Guided tour"}
    >
      {props.mode === "ask" ? (
        <Questions {...props} />
      ) : (
        <GuidedSteps {...props} />
      )}
    </dialog>
  );
}
