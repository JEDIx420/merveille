"use client";
import { InstallStudio } from "@/components/studio-app";
import { StudioSelect } from "@/components/workspace/view-controls";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { useAppearance } from "@/components/experience/provider";
import { Button, Field, PageHeader, readResponse, ui } from "@/components/ui";
import type { Theme, CelebrationLevel } from "@/shared/experience";
export default function Profile() {
  const { principal, refresh } = useSession();
  const { appearance, save, notice } = useAppearance();
  const [name, setName] = useState(""),
    [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (principal) setName(principal.name);
  }, [principal?.name]);
  return (
    <div className={ui.page}>
      <PageHeader
        title="Profile & preferences"
        description="Your name and the way you like to work."
      />
      <InstallStudio />
      <form
        className={ui.form}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await readResponse(
              await fetch("/api/profile", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name }),
              }),
            );
            await refresh();
            setStatus("Profile saved");
          } catch (e: any) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Display name">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            required
          />
        </Field>
        <Field
          label="Sign-in email"
          help="Your invited identity and permissions are managed by your administrator."
        >
          <input readOnly value={principal?.email || ""} />
        </Field>
        <Button disabled={busy}>{busy ? "Saving…" : "Save profile"}</Button>
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
      </form>
      <p>
        <Link href="/trash">Open your Trash</Link> to restore removed tasks.
      </p>
      <section className={ui.panel}>
        <h2>Appearance</h2>
        <Field label="Theme">
          <StudioSelect
            data-tour="profile-theme"
            value={appearance.theme}
            onChange={(e) =>
              save({ ...appearance, theme: e.target.value as Theme })
            }
          >
            <option value="dark">Dark</option>
            <option value="light">Light</option>
            <option value="system">System</option>
          </StudioSelect>
        </Field>
        <Field
          label="Celebrations"
          help="Quiet, silent effects. Motion follows your device preferences."
        >
          <StudioSelect
            data-tour="feedback-level"
            value={appearance.celebrations}
            onChange={(e) =>
              save({
                ...appearance,
                celebrations: e.target.value as CelebrationLevel,
              })
            }
          >
            <option value="full">Full</option>
            <option value="reduced">Reduced</option>
            <option value="off">Off</option>
          </StudioSelect>
        </Field>
        {notice && <p role="status">{notice}</p>}
      </section>
    </div>
  );
}
