"use client";
import { StudioDate } from "@/components/ui/studio-date";
import { businessDateISO } from "@/shared/config";
import { StudioSelect } from "@/components/workspace/view-controls";
import Link from "next/link";
import styles from "./page.module.css";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import {
  PageHeader,
  Field,
  Button,
  ErrorState,
  LoadingState,
  readResponse,
  ui,
} from "@/components/ui";
import { PROJECT_STAGES } from "@/shared/project-onboarding";
export default function AddProject() {
  const { principal, loading } = useSession(),
    router = useRouter();
  const [existing, setExisting] = useState(false),
    [people, setPeople] = useState<any[]>([]),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const requestKey = useRef("");
  const admin = hasCapability(principal, "ADMIN");
  useEffect(() => {
    if (admin)
      fetch("/api/people")
        .then(readResponse)
        .then((d) => {
          setPeople(d.people.filter((p: any) => p.status === "ACTIVE"));
          setReady(true);
        })
        .catch((e) => setError(e.message));
  }, [admin]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    if (!requestKey.current) requestKey.current = crypto.randomUUID();
    try {
      const result = await readResponse(
        await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requestKey: requestKey.current,
            code: form.get("code"),
            name: form.get("name"),
            siteLocation: form.get("siteLocation"),
            stage: form.get("stage"),
            managerUserId: form.get("manager"),
            mainClientUserId: form.get("client"),
            teamUserIds: form.getAll("team"),
            reportedStartDate: form.get("startDate"),
            handoverNotes: form.get("handover"),
            commercialNotes: form.get("commercial"),
          }),
        }),
      );
      router.push(`/projects/${result.projectId}/onboarding`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <LoadingState label="Loading project setup…" variant="form" />;
  if (!principal) return <ErrorState message="Sign in to add a project." />;
  const canIntake =
    admin || principal.intakeAccess || hasCapability(principal, "OWNER");
  return (
    <div className={ui.page}>
      <PageHeader
        title={existing ? "Onboard an existing project" : "Add project"}
        description={
          existing
            ? "Bring ongoing work into your workspace, with its current stage and a traceable handover."
            : "A name and a manager. Add the rest as the project takes shape."
        }
      />
      {error && <ErrorState message={error} />}
      {!existing ? (
        <>
          <section className={ui.panel}>
            {admin && ready ? (
              <form
                className={ui.form}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy) return;
                  setBusy(true);
                  setError("");
                  const form = new FormData(e.currentTarget);
                  if (!requestKey.current)
                    requestKey.current = crypto.randomUUID();
                  try {
                    const result = await readResponse(
                      await fetch("/api/projects", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          mode: "DRAFT",
                          requestKey: requestKey.current,
                          name: form.get("name"),
                          managerUserId: form.get("manager"),
                          stage: form.get("stage"),
                          siteLocation: form.get("site"),
                        }),
                      }),
                    );
                    router.push(`/projects/${result.projectId}/tasks`);
                  } catch (e: any) {
                    setError(e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Field label="Project name">
                  <input
                    name="name"
                    required
                    maxLength={160}
                    placeholder="Name your project"
                  />
                </Field>
                <Field
                  label="Project manager"
                  help="You explicitly give this person manager authority for this project."
                >
                  <StudioSelect data-tour="project-manager" name="manager" required defaultValue="">
                    <option value="" disabled>
                      Choose a manager
                    </option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </StudioSelect>
                </Field>
                <details>
                  <summary>Stage & site (optional)</summary>
                  <Field label="Stage">
                    <StudioSelect name="stage">
                      {PROJECT_STAGES.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </StudioSelect>
                  </Field>
                  <Field label="Site">
                    <input name="site" maxLength={250} />
                  </Field>
                </details>
                <p className={ui.meta}>
                  Start with tasks. Client acceptance and project activation
                  remain separate setup steps.
                </p>
                <Button disabled={busy}>
                  {busy ? "Creating…" : "Create project"}
                </Button>
              </form>
            ) : (
              <p>
                {admin
                  ? "Loading people…"
                  : "An administrator can create a project and select its manager."}
              </p>
            )}
          </section>
          <details>
            <summary>Enquiries & existing project handover</summary>
            <div className={styles.choices}>
              {canIntake && (
                <section className={ui.panel}>
                  <h2>New enquiry</h2>
                  <p>
                    A potential commission, starting with requirements,
                    feasibility and a quotation.
                  </p>
                  <Link className={ui.button} href="/enquiries/new">
                    Create enquiry
                  </Link>
                </section>
              )}
              {admin ? (
                <section className={ui.panel}>
                  <h2>Existing project</h2>
                  <p>
                    Work already underway. Record the current stage, assign the
                    team and reconcile its commercial records without creating a
                    lead.
                  </p>
                  <Button onClick={() => setExisting(true)}>
                    Onboard existing project
                  </Button>
                </section>
              ) : (
                <p>
                  An administrator can onboard existing projects and assign
                  their team.
                </p>
              )}
            </div>
          </details>
        </>
      ) : (
        <>
          <p className={ui.meta}>
            This creates a project in <strong>Setup pending</strong>. It does
            not approve drawings, confirm payments or activate work.
          </p>
          {!ready ? (
            <LoadingState label="Loading available people…" />
          ) : (
            <form onSubmit={submit} className={ui.form}>
              <section className={`${ui.panel} ${styles.section}`}>
                <h2>Project details</h2>
                <Field label="Project name">
                  <input name="name" required maxLength={160} />
                </Field>
                <Field
                  label="Project code"
                  help="Use your existing reference, for example MD-2026-014."
                >
                  <input
                    name="code"
                    required
                    maxLength={40}
                    pattern="[a-zA-Z0-9][a-zA-Z0-9._/\u002d]*"
                  />
                </Field>
                <Field label="Site location">
                  <input name="siteLocation" required maxLength={250} />
                </Field>
                <Field label="Current stage">
                  <StudioSelect name="stage">
                    {PROJECT_STAGES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </StudioSelect>
                </Field>
                <Field label="Original start date (optional)">
                  <StudioDate
                    type="date"
                    name="startDate"
                    max={businessDateISO()}
                  />
                </Field>
                <Field
                  label="Work completed and handover notes"
                  help="Record what has happened so far and what remains. Earlier stages will not be marked approved or completed automatically."
                >
                  <textarea
                    name="handover"
                    required
                    maxLength={5000}
                    rows={4}
                  />
                </Field>
              </section>
              <section className={`${ui.panel} ${styles.section}`}>
                <h2>People and project access</h2>
                <p>
                  Only active accounts appear here.{" "}
                  <Link href="/people" target="_blank" rel="noreferrer">
                    Add an employee or invite a client
                  </Link>{" "}
                  first, then reopen this page after they accept.
                </p>
                <Field
                  label="Project manager"
                  help="This explicitly grants manager authority on this project only."
                >
                  <StudioSelect data-tour="project-manager" name="manager" required defaultValue="">
                    <option value="" disabled>
                      Choose a manager
                    </option>
                    {people.map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </StudioSelect>
                </Field>
                <Field
                  label="Main client and contractual contact"
                  help="Optional during setup. The chosen account receives client access and contractual decision authority for this project."
                >
                  <StudioSelect name="client" defaultValue="">
                    <option value="">Assign later</option>
                    {people.map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </StudioSelect>
                </Field>
                <fieldset>
                  <legend>Employees on this project</legend>
                  <p className={ui.meta}>
                    Selected employees receive Team member access on this
                    project. Finance preparation and issuing are separate
                    grants, available in People & access.
                  </p>
                  {people.map((p) => (
                    <label className={ui.checkbox} key={p.id}>
                      <input type="checkbox" name="team" value={p.id} />
                      {p.name}
                    </label>
                  ))}
                </fieldset>
              </section>
              <section className={`${ui.panel} ${styles.section}`}>
                <h2>Commercial handover</h2>
                <Field
                  label="Quotation, payments and outstanding balances"
                  help="Describe existing references, amounts and any gaps or disputed balances. These are handover notes, not posted financial entries."
                >
                  <textarea
                    name="commercial"
                    required
                    maxLength={5000}
                    rows={4}
                  />
                </Field>
                <p className={ui.meta}>
                  Next, attach the original records and obtain acceptance of the
                  exact quotation or scope. For external-billing projects, an
                  administrator confirms version-bound commercial clearance.
                  The assigned manager activates the project after the applicable
                  checks pass. Handover notes do not post transactions or verify
                  payments.
                </p>
              </section>
              <div className={ui.actions}>
                <Button type="submit" disabled={busy}>
                  {busy
                    ? "Creating project…"
                    : "Create project and continue setup"}
                </Button>
                <Button
                  secondary
                  type="button"
                  onClick={() => setExisting(false)}
                  disabled={busy}
                >
                  Back
                </Button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
