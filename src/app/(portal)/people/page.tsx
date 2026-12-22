"use client";
import {
  canShareInvitation,
  checkInvitationAccess,
  mailNotice,
  InvitationDelivery,
  type InvitationReceipt,
} from "@/components/workspace/invitation-delivery";
import { useSession } from "@/components/session";
import { hasRecentSignIn } from "@/server/auth/principal";
import { StudioSelect } from "@/components/workspace/view-controls";
import { useState, useEffect } from "react";
import Link from "next/link";
import { AccessGrants, AccessProject } from "@/components/access-form";
import { AdminQuotaPanel } from "@/components/admin-quota-panel";
import {
  PageHeader,
  LoadingState,
  ErrorState,
  EmptyState,
  Dialog,
  Field,
  Button,
  Badge,
  readResponse,
  useFeedback,
  ui,
} from "@/components/ui";
import { formatBusinessDate } from "@/shared/config";
import styles from "./people.module.css";
type InvitationRow = {
  id: string;
  email: string;
  display_name: string;
  expires_at: number;
  status: string;
  admission_status: string;
  mail_status?: InvitationReceipt["deliveryStatus"];
};

const draftKey = "merveille.invitation.resume";
export default function People() {
  const { principal } = useSession();
  const feedback = useFeedback();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [employeeMode, setEmployeeMode] = useState(true);
  const [employeeRole, setEmployeeRole] = useState<"TEAM_MEMBER" | "MANAGER">(
    "TEAM_MEMBER",
  );
  function openInvite(employee: boolean) {
    setRestored(false);
    setEmployeeMode(employee);
    setRoles([]);
    setProjects([]);
    setConfirm(false);
    setName("");
    setEmail("");
    setError("");
    setShow(true);
  }
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [roles, setRoles] = useState<string[]>([]);
  const [projects, setProjects] = useState<AccessProject[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<InvitationReceipt | null>(null);
  const [copied, setCopied] = useState(false);
  const [admissionNotice, setAdmissionNotice] = useState("");
  const [restored, setRestored] = useState(false);
  const [stale, setStale] = useState(false);
  useEffect(() => setStale(false), [principal?.authenticatedAt]);
  const elevated = roles.some((r) => r === "ADMIN" || r === "OWNER");
  const needsAuth =
    elevated && (stale || !principal || !hasRecentSignIn(principal));
  useEffect(() => {
    if (!principal || !data) return;
    try {
      const saved = sessionStorage.getItem(draftKey);
      sessionStorage.removeItem(draftKey);
      if (
        !saved ||
        new URL(location.href).searchParams.get("resume") !== "invitation"
      )
        return;
      history.replaceState(history.state, "", "/people");
      const draft = JSON.parse(saved);
      if (
        draft.actor !== principal.id ||
        draft.org !== principal.orgId ||
        !Number.isFinite(draft.until) ||
        draft.until <= Date.now() ||
        !Array.isArray(draft.roles) ||
        !Array.isArray(draft.projects)
      )
        return;
      setEmployeeMode(draft.employeeMode);
      setEmployeeRole(draft.employeeRole);
      setEmail(draft.email);
      setName(draft.name);
      setRoles(draft.roles);
      setProjects(
        draft.projects.filter((p: AccessProject) =>
          data.projects.some(
            (current: { id: string }) => current.id === p.projectId,
          ),
        ),
      );
      // Require a deliberate review after verification. Never persist confirmation or auto-submit.
      setConfirm(false);
      setRestored(true);
      setShow(true);
    } catch {
      /* The administrator may have declined temporary browser storage. */
    }
  }, [principal, data]);
  function verifyInvitation() {
    if (!principal || busy) return;
    try {
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({
          actor: principal.id,
          org: principal.orgId,
          until: Date.now() + 10 * 60_000,
          employeeMode,
          employeeRole,
          name,
          email,
          roles,
          projects,
        }),
      );
      location.assign("/api/auth/logout?resume=invitation");
    } catch {
      setError(
        "This browser cannot keep the draft. Allow temporary site storage or sign back in before starting.",
      );
    }
  }
  async function load() {
    setLoading(true);
    setError("");
    try {
      setData(await readResponse(await fetch("/api/people")));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);
  async function invite(e: React.FormEvent) {
    e.preventDefault();
    if (needsAuth) {
      setStale(true);
      setConfirm(false);
      return;
    }
    setBusy(true);
    setError("");
    setAdmissionNotice("");
    try {
      const response = await fetch("/api/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          displayName: name,
          roles,
          projects,
          confirmElevation: confirm,
        }),
      });
      if (
        response.status === 403 &&
        elevated &&
        (
          await response
            .clone()
            .json<{ code?: string }>()
            .catch(() => null)
        )?.code === "RECENT_AUTH_REQUIRED"
      ) {
        setStale(true);
        setConfirm(false);
        return;
      }
      const res = await readResponse(response);
      setResult({ ...res, email: email.trim() });
      setCopied(false);
      setShow(false);
      setEmail("");
      setName("");
      setRoles([]);
      setProjects([]);
      setConfirm(false);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function dismissReceipt() {
    if (busy || !result) return;
    if (
      !copied &&
      canShareInvitation(result) &&
      !(await feedback.confirm(
        "Close without copying the invitation? You’ll need to reissue it to get a new link.",
      ))
    )
      return;
    setResult(null);
  }
  async function manage(inv: InvitationRow, action: "REVOKE" | "REISSUE") {
    const message =
      action === "REISSUE"
        ? inv.status === "REVOKED"
          ? `Invite ${inv.email} again with the previously revoked permissions? This creates a new private link.`
          : `Create a new invitation link for ${inv.email}? The previous link will stop working.`
        : `Revoke the invitation for ${inv.email}? They will no longer be able to accept this link.`;
    if (!(await feedback.confirm(message))) return;
    setBusy(true);
    setAdmissionNotice("");
    setError("");
    try {
      const res = await readResponse(
        await fetch(`/api/invitations/${encodeURIComponent(inv.id)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        }),
      );
      if (action === "REISSUE") {
        setResult({ ...res, email: inv.email });
        setCopied(false);
      }
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function retryInvitation(inv: InvitationRow) {
    setBusy(true);
    setAdmissionNotice("");
    setError("");
    try {
      const next = await checkInvitationAccess(inv.id);
      await load();
      if (next.admissionStatus === "READY") {
        setAdmissionNotice(
          mailNotice(next.deliveryStatus) ||
            `Sign-in is ready for ${inv.email}. They can reopen their original link. Choose Reissue only if you need a new link.`,
        );
      } else {
        setError(
          "Sign-in is still unavailable. Ask the workspace administrator to check Cloudflare Access.",
        );
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function retryAdmission() {
    setBusy(true);
    setError("");
    setAdmissionNotice("");
    try {
      const admission = await readResponse(
        await fetch("/api/people/admission", { method: "POST" }),
      );
      await load();
      if (admission.status !== "READY")
        setError(
          "Invitation access is not ready yet. Retry shortly, or contact the person who set up this workspace.",
        );
      else setAdmissionNotice("Invitation access is up to date.");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={ui.page}>
      <PageHeader
        title="People & access"
        description="Add employees, invite clients and consultants, and control what each person can see and do."
        actions={
          data && (
            <div className={ui.actions}>
              <Button disabled={busy} onClick={() => openInvite(true)}>
                Add employee
              </Button>
              <Button
                secondary
                disabled={busy}
                onClick={() => openInvite(false)}
              >
                Invite client or consultant
              </Button>
            </div>
          )
        }
      />
      {!show && error && <ErrorState message={error} retry={load} />}
      {result && (
        <Dialog title="Invitation created" onClose={dismissReceipt}>
          <InvitationDelivery
            invitation={result}
            busy={busy}
            setBusy={setBusy}
            onChange={(next) => {
              setResult(next);
              void load();
            }}
            onCopied={() => setCopied(true)}
          />
        </Dialog>
      )}
      {loading ? (
        <LoadingState label="Loading people…" />
      ) : (
        data && (
          <>
            <div className={ui.tableWrap}>
              {data.people?.length > 0 && (
                <table className={`${ui.table} ${styles.directory}`}>
                  <thead>
                    <tr>
                      <th>Person</th>
                      <th>Capabilities</th>
                      <th>Projects</th>
                      <th>Status</th>
                      <th>Access</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.people?.map((p: any) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.name}</strong>
                          <small>{p.email}</small>
                        </td>
                        <td data-label="Capabilities">
                          {p.roles?.length
                            ? p.roles.map((r: string) => (
                                <Badge key={r}>{r}</Badge>
                              ))
                            : "Project permissions only"}
                        </td>
                        <td data-label="Projects">
                          {
                            new Set(p.projects?.map((m: any) => m.project_id))
                              .size
                          }
                        </td>
                        <td data-label="Status">
                          <Badge>{p.status}</Badge>
                        </td>
                        <td>
                          <Link href={`/people/${p.id}`}>Manage access</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {!data.people?.length && (
                <EmptyState
                  title="No people yet"
                  description="Invite a person to start assigning access."
                />
              )}
            </div>
            <section className={ui.panel}>
              <div className={ui.sectionToolbar}>
                <h2>Invitations</h2>
                <Button secondary disabled={busy} onClick={retryAdmission}>
                  Refresh invitation access
                </Button>
              </div>
              {admissionNotice && (
                <p role="status" className={ui.successNotice}>
                  {admissionNotice}
                </p>
              )}
              {data.invitations?.length ? (
                data.invitations.map((inv: InvitationRow) => {
                  const expired =
                    inv.status === "EXPIRED" ||
                    (inv.status === "PENDING" && inv.expires_at <= Date.now());
                  const pending = inv.status === "PENDING" && !expired;
                  const ready = inv.admission_status === "READY";
                  return (
                    <div
                      className={`${ui.row} ${styles.invitation}`}
                      key={inv.id}
                    >
                      <div>
                        <strong>{inv.display_name}</strong>
                        <p>{inv.email}</p>
                        <Badge>
                          {expired
                            ? "EXPIRED"
                            : pending
                              ? ready
                                ? "Sign-in ready"
                                : "Sign-in pending"
                              : inv.status}
                        </Badge>
                        {pending && inv.mail_status && (
                          <p className={ui.meta}>
                            {mailNotice(inv.mail_status)}
                          </p>
                        )}
                        <p className={ui.meta}>
                          {inv.status === "ACCEPTED"
                            ? "Invitation accepted · no scheduled access expiry. Manage access above."
                            : inv.status === "REVOKED" || expired
                              ? "This link no longer works. Reissue only if this person should have access."
                              : ready
                                ? `Waiting for acceptance. Link expires ${formatBusinessDate(inv.expires_at)}.`
                                : "Check sign-in before sharing. Retrying keeps the current link."}
                        </p>
                      </div>
                      <div className={ui.actions}>
                        {pending && (
                          <Button
                            secondary
                            disabled={busy}
                            onClick={() => retryInvitation(inv)}
                          >
                            {ready ? "Check sign-in" : "Retry sign-in setup"}
                          </Button>
                        )}
                        {inv.status !== "ACCEPTED" && (
                          <Button
                            secondary
                            disabled={busy}
                            onClick={() => manage(inv, "REISSUE")}
                          >
                            Reissue
                          </Button>
                        )}
                        {pending && (
                          <Button
                            secondary
                            disabled={busy}
                            onClick={() => manage(inv, "REVOKE")}
                          >
                            Revoke
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <EmptyState
                  title="No pending invitations"
                  description="Invitations and their actual setup status will appear here."
                />
              )}
            </section>
          </>
        )
      )}
      {show && (
        <Dialog
          title={employeeMode ? "Add employee" : "Invite client or consultant"}
          onClose={() => {
            if (!busy) setShow(false);
          }}
        >
          <form onSubmit={invite} className={ui.form}>
            {error && <ErrorState message={error} />}
            {restored && (
              <p role="status">
                Invitation draft restored. Review the address and permissions
                before confirming.
              </p>
            )}
            <Field label="Full name">
              <input
                required
                autoComplete="off"
                disabled={busy}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field
              label="Exact email address"
              help="Enter the exact address they will use to request a sign-in code. Aliases count as separate addresses."
            >
              <input
                required
                type="email"
                autoComplete="off"
                disabled={busy}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            {employeeMode && (
              <>
                <p>
                  Add an employee using their own sign-in email. Choose only the
                  projects and permissions needed for their work.
                </p>
                <Field
                  label="Default role for newly selected projects"
                  help="Choose a project below to apply this role. You can customise each selected project's roles separately."
                >
                  <StudioSelect
                    value={employeeRole}
                    onChange={(e) =>
                      setEmployeeRole(
                        e.target.value as "TEAM_MEMBER" | "MANAGER",
                      )
                    }
                  >
                    <option value="TEAM_MEMBER">
                      Team member — internal project work
                    </option>
                    <option value="MANAGER">
                      Project manager — project approvals and releases
                    </option>
                  </StudioSelect>
                </Field>
              </>
            )}
            <AccessGrants
              defaultProjectRole={employeeMode ? employeeRole : undefined}
              employeeOnly={employeeMode}
              roles={roles}
              setRoles={setRoles}
              projects={projects}
              setProjects={setProjects}
              options={data?.projects || []}
              verifyInvitation={needsAuth ? verifyInvitation : undefined}
              confirm={confirm}
              setConfirm={setConfirm}
            />
            <p className={ui.meta}>
              {data?.automaticEmail
                ? "The workspace will email a private link once sign-in is ready."
                : "Email delivery is not connected. Copy the private link and send it yourself."}{" "}
              The link lasts 72 hours. Once accepted, account access continues
              until an administrator removes it.
            </p>
            {!needsAuth && (
              <Button type="submit" disabled={busy}>
                {busy
                  ? "Creating invitation…"
                  : employeeMode
                    ? "Create employee invitation"
                    : "Create invitation"}
              </Button>
            )}
          </form>
        </Dialog>
      )}
      <AdminQuotaPanel />
    </div>
  );
}
