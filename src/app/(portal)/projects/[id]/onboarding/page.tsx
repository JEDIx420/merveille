"use client";
import { directDelivery } from "@/shared/studio-delivery";
import { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  PageHeader,
  LoadingState,
  ErrorState,
  Badge,
  readResponse,
  ui,
} from "@/components/ui";
export default function Onboarding({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [data, setData] = useState<any>(null),
    [error, setError] = useState("");
  async function load() {
    setError("");
    try {
      setData(await readResponse(await fetch(`/api/projects/${id}`)));
    } catch (e: any) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, [id]);
  if (error) return <ErrorState message={error} retry={load} />;
  if (!data) return <LoadingState label="Loading project setup…" variant="form" />;
  if (!data.onboarding && !data.draftSetup)
    return (
      <ErrorState message="No existing-project onboarding record is available to this account." />
    );
  const p = data.project,
    o = data.onboarding;
  return (
    <div className={ui.page}>
      <PageHeader
        title={`${p.name} · project setup`}
        description={
          o
            ? "Bring existing records together and complete the project approvals."
            : "Your workspace is ready for tasks. The manager can activate it from Overview."
        }
      />
      {o && (
        <section className={ui.panel}>
          <Badge>{p.status === "DRAFT" ? "Setup pending" : p.status}</Badge>
          <h2>Original handover record</h2>
          <p>
            {p.stage ? <strong>{p.stage}</strong> : "No stages selected"}
            {o.reported_start_date ? ` · Started ${o.reported_start_date}` : ""}
          </p>
          <h3>Work completed and next steps</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{o.handover_notes}</p>
          {!directDelivery && <><h3>Commercial history to reconcile</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{o.commercial_notes}</p>
          <p className={ui.meta}>
            These notes preserve the onboarding account. They do not certify
            earlier approvals, verify payments or change ledger balances.
          </p></>}
        </section>
      )}
      <section className={ui.panel}>
        <h2>Complete setup</h2>
        <ol>
          <li>
            <Link href="/people">
              Assign employees, consultants and the main client
            </Link>
            . Check who can see this project.{" "}
            {p.main_client_user_id
              ? "A contractual client contact is assigned."
              : "You can add a client later."}
          </li>
          <li>
            <Link href={`/projects/${id}/documents`}>
              Attach the original agreement and supporting documents
            </Link>
            . Keep internal and client-visible records separate.
          </li>
          {!directDelivery && <li>
            <Link href={`/projects/${id}/finance`}>
              Review the accepted scope and commercial clearance
            </Link>
            . Staff prepares, the manager approves, and the contractual client
            accepts the exact quotation. For external-billing projects, an
            administrator confirms external commercial clearance tied to that
            accepted version. Supporting evidence alone does not confirm clearance.
          </li>}
          <li>
            <Link href={`/projects/${id}/overview`}>
              Have the assigned manager review and activate
            </Link>
            . Stages can be added whenever the team needs them.
          </li>
        </ol>
        <p className={ui.meta}>
          Existing deliverables still need consultant approval of the exact revision
          and manager release before clients can see them.
        </p>
      </section>
      <Link href={`/projects/${id}/overview`}>Open project overview</Link>
    </div>
  );
}
