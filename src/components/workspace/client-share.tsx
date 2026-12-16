"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  Copy,
  Link2,
  LockKeyhole,
  Share2,
  UserPlus,
} from "lucide-react";
import { useSession } from "@/components/session";
import {
  Button,
  Dialog,
  Field,
  readResponse,
  useFeedback,
} from "@/components/ui";
import {
  canManagePeopleAndAccess,
  canReadInternalNotes,
} from "@/server/auth/policy";
import {
  clientInvitation,
  projectClients,
  projectOverviewUrl,
} from "@/shared/client-sharing";
import { Avatar } from "./studio-controls";
import styles from "./client-share.module.css";

type Project = {
  id: string;
  name: string;
  code: string;
  status: string;
  is_archived?: number;
};
type Invitation = {
  invitationUrl: string;
  admissionStatus: string;
  expiresAt: number;
};

export function ClientShare({
  project,
  compact = false,
}: {
  project: Project;
  compact?: boolean;
}) {
  const { principal } = useSession();
  const [open, setOpen] = useState(false);
  if (!principal || !canReadInternalNotes(principal, project.id)) return null;
  return (
    <>
      <button
        type="button"
        data-tour="client-share"
        className={styles.trigger}
        data-compact={compact}
        aria-haspopup="dialog"
        aria-label={compact ? `Share with client · ${project.name}` : "Share with client"}
        title="Share with client"
        onClick={() => setOpen(true)}
      >
        <Share2 size={15} aria-hidden />
        <span>Share<span> with client</span></span>
      </button>
      {open &&
        createPortal(
          <ClientAccess
            key={principal.id + ":" + project.id}
            project={project}
            admin={canManagePeopleAndAccess(principal)}
            close={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  );
}

function CopyLink({
  url,
  invitation,
  onCopied,
}: {
  url: string;
  invitation?: boolean;
  onCopied?: () => void;
}) {
  const [state, setState] = useState<"copied" | "manual" | null>(null);
  const fallback = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state === "manual") fallback.current?.select();
  }, [state]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
      onCopied?.();
    } catch {
      setState("manual");
    }
  }
  return (
    <>
      <Button onClick={copy} type="button" aria-live="polite">
        {state === "copied" ? (
          <>
            <Check size={16} aria-hidden /> Link copied
          </>
        ) : (
          <>
            {invitation ? (
              <Copy size={16} aria-hidden />
            ) : (
              <Link2 size={16} aria-hidden />
            )}
            {invitation ? "Copy invitation link" : "Copy project link"}
          </>
        )}
      </Button>
      {state === "manual" && (
        <label className={styles.manual}>
          Copy this private link manually
          <input
            ref={fallback}
            readOnly
            onFocus={(e) => e.currentTarget.select()}
            onCopy={onCopied}
            value={url}
          />
        </label>
      )}
    </>
  );
}

function ClientAccess({
  project,
  admin,
  close,
}: {
  project: Project;
  admin: boolean;
  close: () => void;
}) {
  const { readWorkspace } = useSession();
  const feedback = useFeedback();
  const [clients, setClients] = useState<ReturnType<
    typeof projectClients
  > | null>(null);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [inviting, setInviting] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Invitation | null>(null);
  const [saved, setSaved] = useState(false);
  const archive = !!project.is_archived || project.status === "ARCHIVED";
  const canInvite = admin && !archive;

  useEffect(() => {
    const controller = new AbortController();
    readWorkspace(
      `/api/projects/${encodeURIComponent(project.id)}/participants`,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted)
          setClients(projectClients(data.participants));
      })
      .catch((e) => {
        if (!controller.signal.aborted) setLoadError(e.message);
      });
    return () => controller.abort();
  }, [project.id, readWorkspace, retry]);

  async function dismiss() {
    if (saving) return;
    if (result && !saved) {
      if (
        !(await feedback.confirm(
          "Close without copying the invitation? You’ll need to reissue it in People & access to get a new link.",
        ))
      )
        return;
    } else if (
      !result &&
      (name || email) &&
      !(await feedback.confirm("Discard this client invitation draft?"))
    )
      return;
    close();
  }
  async function invite() {
    if (!canInvite || saving || result || !clients) return;
    setSaving(true);
    setError("");
    try {
      const data = await readResponse(
        await fetch("/api/people", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(clientInvitation(project.id, name, email)),
        }),
      );
      if (!/^\/invite\/accept#token=[a-f0-9]{64}$/.test(data.invitationUrl))
        throw new Error(
          "Check People & access for this invitation before trying again.",
        );
      setResult(data);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Check People & access before trying again.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog title="Share with client" onClose={dismiss}>
      <div className={styles.panel}>
        <div className={styles.identity}>
          <span className={styles.lock}>
            <LockKeyhole size={19} aria-hidden />
          </span>
          <div>
            <p>
              {project.code} ·{" "}
              {archive
                ? "Archived"
                : project.status === "DRAFT"
                  ? "Setup pending"
                  : "Sign-in required"}
            </p>
            <h3>{project.name}</h3>
          </div>
        </div>
        {loadError ? (
          <div className={styles.section}>
            <p role="alert">{loadError}</p>
            <Button
              secondary
              onClick={() => {
                setLoadError("");
                setRetry((r) => r + 1);
              }}
            >
              Try again
            </Button>
          </div>
        ) : !clients ? (
          <p role="status">Checking client access…</p>
        ) : result && admin ? (
          <div className={styles.section}>
            <h3 role="status" tabIndex={-1} autoFocus>
              Invitation created
            </h3>
            <p>
              {result.admissionStatus === "READY"
                ? "Share the link privately with"
                : "Sign-in is being prepared. Save this link and wait for access to be ready before sharing it with"}{" "}
              <strong>{email}</strong>. Only this email can accept.
            </p>
            <p>
              No email was sent. The link expires{" "}
              {new Date(result.expiresAt).toLocaleString("en-GB", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
              .
            </p>
            <CopyLink
              invitation
              url={new URL(result.invitationUrl, location.origin).href}
              onCopied={() => setSaved(true)}
            />
          </div>
        ) : inviting && canInvite ? (
          <form
            className={styles.section}
            onSubmit={(e) => {
              e.preventDefault();
              void invite();
            }}
          >
            <h3>Invite a client representative</h3>
            <p>
              This invitation adds access to this project only, with no new
              financial access or contract approval rights.
            </p>
            <Field label="Full name">
              <input
                autoFocus
                required
                value={name}
                disabled={saving}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
            </Field>
            <Field label="Client email">
              <input
                required
                type="email"
                value={email}
                disabled={saving}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
              />
            </Field>
            <p>
              Use the exact address they’ll sign in with. You’ll get a private
              link to send yourself.
            </p>
            {error && <p role="alert">{error}</p>}
            <div className={styles.actions}>
              <Button
                secondary
                type="button"
                disabled={saving}
                onClick={() => setInviting(false)}
              >
                Back
              </Button>
              <Button
                type="submit"
                disabled={saving || !email.trim() || !name.trim()}
              >
                {saving ? "Creating…" : "Create invitation"}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className={styles.section}>
              <h3>
                {clients.length
                  ? `Clients with access · ${clients.length}`
                  : "No clients have access yet"}
              </h3>
              {clients.length > 0 && (
                <ul className={styles.people}>
                  {clients.map((client) => (
                    <li key={client.id}>
                      <Avatar name={client.name} />
                      <div>
                        <strong>{client.name}</strong>
                        <p>{client.role}</p>
                      </div>
                      {canInvite && (
                        <Link
                          href={`/people/${encodeURIComponent(client.id)}`}
                          aria-label={`Manage access for ${client.name}`}
                        >
                          Manage <ArrowUpRight size={14} aria-hidden />
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <p>
                {archive
                  ? "This archive is read-only. Existing clients can view and download records available to them."
                  : project.status === "DRAFT"
                    ? "Setup is still in progress. Clients can sign in before the project starts. Drafts and internal tasks stay private."
                    : "Clients see published updates and released drawings. Internal tasks and notes stay private."}
              </p>
              {clients.length > 0 && (
                <p>
                  The project link opens their overview after sign-in. Copying
                  it doesn’t grant access.
                </p>
              )}
              {!archive && !admin && (
                <p>Ask an administrator to invite new clients.</p>
              )}
              <div className={styles.actions}>
                {clients.length > 0 && (
                  <CopyLink
                    url={projectOverviewUrl(location.origin, project.id)}
                  />
                )}
                {canInvite && (
                  <Button
                    secondary={clients.length > 0}
                    onClick={() => setInviting(true)}
                  >
                    <UserPlus size={16} aria-hidden />
                    {name || email ? "Continue invitation" : "Invite client"}
                  </Button>
                )}
              </div>
            </div>
            {canInvite && (
              <p className={styles.more}>
                For existing accounts or main client access, open{" "}
                <Link href="/people">
                  People &amp; access <ArrowUpRight size={14} aria-hidden />
                </Link>
              </p>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
