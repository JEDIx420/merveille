"use client";

import { useEffect, useRef } from "react";

// Keep the same URL and session. Never persist form contents, replay a write,
// or interrupt someone in an editor, upload, sign-in or invitation flow.
export function useStudioUpdate(build?: string) {
  const edited = useRef(new Set<Element>());
  const lastAction = useRef(0);
  useEffect(() => {
    const active = () => {
      lastAction.current = Date.now();
    };
    const edit = (event: Event) => {
      if (event.target instanceof Element) edited.current.add(event.target);
      active();
    };
    const events = ["pointerdown", "keydown", "scroll"];
    events.forEach((name) => document.addEventListener(name, active, true));
    document.addEventListener("input", edit, true);
    document.addEventListener("change", edit, true);
    return () => {
      events.forEach((name) =>
        document.removeEventListener(name, active, true),
      );
      document.removeEventListener("input", edit, true);
      document.removeEventListener("change", edit, true);
    };
  }, []);
  useEffect(() => {
    if (!build) return;
    const attempt = () => {
      if (
        document.hidden ||
        !navigator.onLine ||
        Date.now() - lastAction.current < 8000
      )
        return;
      if (
        /^\/(?:auth|sign-in|invite|invitations|login|setup)(?:\/|$)/.test(
          location.pathname,
        )
      )
        return;
      for (const element of edited.current) {
        if (element.isConnected) return;
        edited.current.delete(element);
      }
      if (
        document.querySelector(
          'dialog[open], [role="dialog"], [aria-busy="true"], [role="alertdialog"], [contenteditable="true"], input:focus, textarea:focus, form:focus-within, input[type="file"]:valid[required]',
        )
      )
        return;
      try {
        const key = "studio:auto-reload";
        if (sessionStorage.getItem(key) === build) return;
        sessionStorage.setItem(key, build);
      } catch {
        return;
      }
      window.location.reload();
    };
    const timer = setInterval(attempt, 2000);
    return () => clearInterval(timer);
  }, [build]);
}
