"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import flow from "./task-flow.module.css";

const narrow = "(max-width: 700px)";

function subscribe(update: () => void) {
  const query = window.matchMedia(narrow);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

export function usePhoneTasks() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(narrow).matches,
    () => false,
  );
}

export type SheetTitle = "Manage view" | "Filters" | "Saved views";

export function PhoneTaskSheet({
  title,
  onClose,
  onReset,
  onBack,
  children,
}: {
  title: SheetTitle;
  onClose: () => void;
  onReset?: () => void;
  onBack?: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    const prior = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (prior instanceof HTMLElement && prior.isConnected)
        prior.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    dialog.current?.scrollTo(0, 0);
    done.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <dialog
      ref={dialog}
      className={flow.phoneSheet}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        (onBack || onClose)();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (
          event.clientY < rect.top ||
          event.clientX < rect.left ||
          event.clientX > rect.right
        )
          onClose();
      }}
    >
      <header>
        {onBack ? (
          <button
            type="button"
            aria-label="Back to Manage view"
            onClick={onBack}
          >
            <ChevronLeft aria-hidden />
          </button>
        ) : (
          <button type="button" onClick={onReset}>
            Reset
          </button>
        )}
        <h2>{title}</h2>
        <button type="button" ref={done} onClick={onClose}>
          Done
        </button>
      </header>
      <div className={flow.phoneBody} key={title}>
        {children}
      </div>
    </dialog>
  );
}
