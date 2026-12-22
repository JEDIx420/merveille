"use client";
import { useEffect } from "react";
import { AuthShell } from "@/components/shells";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  // A failed Next.js route import can stay rejected in the current document.
  // Resetting React alone keeps throwing the same error. Reload only the
  // failed screen, once per minute per tab, with no form resubmission.
  const missingScreen =
    error.name === "ChunkLoadError" ||
    /Loading (?:CSS )?chunk [^ ]+ failed/.test(error.message);
  useEffect(() => {
    if (!missingScreen ||
        /^\/(?:auth|sign-in|invite|invitations|login|setup)(?:\/|$)/.test(location.pathname))
      return;
    const recover = () => {
      if (!navigator.onLine || document.hidden) return;
      try {
        const key = "studio:route-retry";
        if (Date.now() - Number(sessionStorage.getItem(key)) < 60_000) return;
        sessionStorage.setItem(key, String(Date.now()));
      } catch {
        return;
      }
      location.reload();
    };
    const timer = setTimeout(recover, 1200);
    window.addEventListener("online", recover);
    document.addEventListener("visibilitychange", recover);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", recover);
      document.removeEventListener("visibilitychange", recover);
    };
  }, [missingScreen]);

  return (
    <AuthShell>
      <h1>Unable to open this page</h1>
      {missingScreen ? (
        <>
          <p>Part of the workspace didn’t load. Check your connection and reopen this page.</p>
          <button className="btn-primary" onClick={() => location.reload()}>
            Reload page
          </button>
        </>
      ) : (
        <>
          <p>
            Your changes have not been confirmed. Try again, or return to your
            workspace.
          </p>
          <button className="btn-primary" onClick={reset}>
            Try again
          </button>
        </>
      )}
      <p>
        <a href="/overview">Return to workspace</a>
      </p>
    </AuthShell>
  );
}
