"use client";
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
            : "Your workspace is ready for tasks. Complete commercial setup before activating the project."
        }
      />
      {o && (
        <section className={ui.panel}>
          <Badge>{p.status === "DRAFT" ? "Setup pending" : p.status}</Badge>
          <h2>Original handover record</h2>
          <p>
            Reported stage: <strong>{p.stage}</strong>
            {o.reported_start_date ? ` · Started ${o.reported_start_date}` : ""}
          </p>
          <h3>Work completed and next steps</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{o.handover_notes}</p>
          <h3>Commercial history to reconcile</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{o.commercial_notes}</p>
          <p className={ui.meta}>
            These notes preserve the onboarding account. They do not certify
            earlier approvals, verify payments or change ledger balances.
          </p>
        </section>
      )}
      <section className={ui.panel}>
        <h2>Complete setup</h2>
        <ol>
          <li>
            <Link href="/people">
              Assign employees, consultants and the main client
            </Link>
            . Keep project roles, financial access and contractual authority
            explicit.{" "}
            {p.main_client_user_id
              ? "A contractual client contact is assigned."
              : "A contractual client contact is still required."}
          </li>
          <li>
            <Link href={`/projects/${id}/documents`}>
              Attach the original agreement and supporting documents
            </Link>
            . Keep internal and client-visible records separate.
          </li>
          <li>
            <Link href={`/projects/${id}/finance`}>
              Review the accepted scope and commercial clearance
            </Link>
            . Staff prepares, the manager approves, and the contractual client
            accepts the exact quotation. For external-billing projects, an
            administrator confirms external commercial clearance tied to that
            accepted version. Supporting evidence alone does not confirm clearance.
          </li>
          <li>
            <Link href={`/projects/${id}/overview`}>
              Have the assigned manager review and activate
            </Link>
            . External-billing projects require the accepted quotation and
            administrator-confirmed clearance for that version. Existing
            historical commercial rules remain in effect where applicable.
          </li>
        </ol>
        <p className={ui.meta}>
          Existing drawings still need consultant approval of the exact revision
          and manager release before clients can see them. Additional work
          follows its own accepted scope, applicable commercial clearance and manager
          authorisation.
        </p>
      </section>
      <Link href={`/projects/${id}/overview`}>Open project overview</Link>
    </div>
  );
}
