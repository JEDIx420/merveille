"use client";
import { useState, useEffect, useRef } from "react";
import { Button, ErrorState, Field, readResponse, ui } from "@/components/ui";

export default function InvitationPage() {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const value =
      new URLSearchParams(location.search).get("token") ||
      new URLSearchParams(location.hash.slice(1)).get("token") ||
      location.hash.slice(1);
    if (value) history.replaceState(history.state, "", location.pathname);
    setToken(value);
  }, []);

  function restore(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = e.currentTarget.querySelector("input")!;
    const link = input.value.trim();
    input.value = "";
    // Never navigate to the pasted URL or send it to the server.
    const prefix = location.origin + "/invite/accept#token=";
    const value = link.slice(prefix.length);
    if (!link.startsWith(prefix) || !/^[a-f0-9]{64}$/.test(value)) {
      setError(
        "Paste the full private invitation link for this workspace. If you no longer have it, ask for a new invitation.",
      );
      return;
    }
    setError("");
    setToken(value);
  }
  async function accept() {
    if (!token || busy) return;
    setBusy(true);
    setError("");
    try {
      await readResponse(
        await fetch("/api/invite/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        }),
      );
      setToken("");
      setAccepted(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h1>
        {accepted ? "Welcome to your workspace" : "Join Merveille Designs"}
      </h1>
      {accepted ? (
        <>
          <p>
            Your invitation has been accepted. Your projects are ready to open.
          </p>
          <a href="/overview" className="btn-primary auth-action">
            Open workspace
          </a>
        </>
      ) : token === null ? (
        <p role="status">Checking your invitation link…</p>
      ) : token ? (
        <>
          <p>
            Accept this invitation to open the projects shared with your invited
            email address.
          </p>
          {error && <ErrorState message={error} />}
          <Button onClick={accept} disabled={busy}>
            {busy ? "Accepting…" : "Accept invitation"}
          </Button>
        </>
      ) : (
        <>
          <p>
            This page is missing the private part of your invitation. Reopen the
            original link in this browser or paste it below.
          </p>
          <form onSubmit={restore} className={ui.form}>
            <Field label="Original invitation link">
              <input
                type="text"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                required
              />
            </Field>
            {error && <ErrorState message={error} />}
            <Button type="submit">Continue</Button>
          </form>
        </>
      )}
      {!accepted && (
        <p className="auth-help">
          Wrong account? <a href="/api/auth/logout">Sign out</a> and reopen the
          original link with the email address you were invited to use.
        </p>
      )}
    </>
  );
}
