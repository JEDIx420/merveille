"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  CircleCheck,
  Clock3,
  Copy,
  Link2,
  RefreshCw,
} from "lucide-react";
import { Button, readResponse } from "@/components/ui";
import styles from "./invitation-delivery.module.css";

export type InvitationReceipt = {
  invitationId: string;
  invitationUrl?: string;
  expiresAt: number;
  admissionStatus: string;
  deliveryStatus?:
    | "COPY_LINK"
    | "SENT"
    | "QUEUED"
    | "SENDING"
    | "FAILED"
    | "UNKNOWN";
  email: string;
};

export function mailNotice(status: InvitationReceipt["deliveryStatus"]) {
  switch (status) {
    case "SENT":
      return "Resend accepted the invitation. The recipient can sign in and choose Accept invitation.";
    case "SENDING":
      return "Sending the invitation through Resend.";
    case "QUEUED":
      return "Email queued. The workspace will send it once sign-in is ready.";
    case "FAILED":
      return "Email failed. Check the Resend connection before reissuing, or share the link privately.";
    case "UNKNOWN":
      return "Resend did not confirm sending. Check with the recipient before reissuing.";
    default:
      return "";
  }
}

export function canShareInvitation(invitation: InvitationReceipt) {
  return (
    !["SENT", "SENDING", "QUEUED"].includes(invitation.deliveryStatus ?? "") &&
    invitation.admissionStatus === "READY" &&
    invitation.expiresAt > Date.now() &&
    /^\/invite\/accept#token=[a-f0-9]{64}$/.test(invitation.invitationUrl ?? "")
  );
}

export async function checkInvitationAccess(id: string) {
  const receipt = await readResponse(
    await fetch(`/api/invitations/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REFRESH_ACCESS" }),
    }),
  );
  if (receipt.invitationId !== id)
    throw new Error("Check the invitation in People & access before sharing.");
  return receipt as Pick<
    InvitationReceipt,
    "invitationId" | "admissionStatus" | "expiresAt" | "deliveryStatus"
  >;
}

export function CopyLink({
  url,
  invitation,
  onCopied,
}: {
  url: string;
  invitation?: boolean;
  onCopied?: () => void;
}) {
  const [state, setState] = useState<"copied" | "manual" | null>(null);
  const [reveal, setReveal] = useState(false);
  const fallback = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (reveal) fallback.current?.select();
  }, [reveal]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
      onCopied?.();
    } catch {
      setState("manual");
      setReveal(true);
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
      {(invitation || state === "manual" || reveal) && (
        <Button
          type="button"
          secondary
          aria-expanded={reveal}
          onClick={() => setReveal((show) => !show)}
        >
          {reveal ? "Hide private link" : "Show private link"}
        </Button>
      )}
      {reveal && (
        <label className={styles.manual}>
          Copy this private link manually
          <input
            ref={fallback}
            readOnly
            autoComplete="off"
            spellCheck={false}
            onFocus={(e) => e.currentTarget.select()}
            onCopy={onCopied}
            value={url}
          />
        </label>
      )}
    </>
  );
}

/** The one-time link is held only in this page's state. A retry never rotates it. */
export function InvitationDelivery({
  invitation,
  busy,
  setBusy,
  onChange,
  onCopied,
}: {
  invitation: InvitationReceipt;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onChange: (next: InvitationReceipt) => void;
  onCopied: () => void;
}) {
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const { email, expiresAt, invitationId, admissionStatus } = invitation;
  useEffect(() => {
    if (!expiresAt) return;
    const timer = setTimeout(
      () => setExpired(true),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [expiresAt]);
  const ready = !expired && canShareInvitation(invitation);
  const mail = mailNotice(invitation.deliveryStatus);
  const automatic =
    !expired &&
    expiresAt > Date.now() &&
    !ready &&
    admissionStatus === "READY" &&
    ["SENT", "SENDING", "QUEUED"].includes(invitation.deliveryStatus ?? "");
  const sent = automatic && invitation.deliveryStatus === "SENT";
  const needsLink =
    expired ||
    expiresAt <= Date.now() ||
    !invitationId ||
    admissionStatus === "READY";
  async function retry() {
    setBusy(true);
    setError("");
    try {
      const next = await checkInvitationAccess(invitationId);
      // A reissue in another window supersedes the link held by this tab.
      onChange({
        ...invitation,
        ...(next.expiresAt !== expiresAt ? { invitationUrl: undefined } : {}),
        admissionStatus: next.admissionStatus,
        deliveryStatus: next.deliveryStatus ?? invitation.deliveryStatus,
        expiresAt: next.expiresAt,
      });
      if (next.admissionStatus !== "READY")
        setError(
          "Sign-in is still unavailable. Ask the workspace administrator to check Cloudflare Access.",
        );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not check sign-in. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const Icon = ready || sent ? CircleCheck : Clock3;
  return (
    <section className={styles.delivery} aria-label="Invitation delivery">
      <div className={styles.status} data-ready={ready || sent} role="status">
        <Icon size={18} aria-hidden />
        <div>
          <strong>
            {automatic
              ? sent
                ? "Invitation emailed"
                : "Email pending"
              : ready
                ? "Ready to share"
                : needsLink
                  ? "Link unavailable"
                  : "Sign-in pending"}
          </strong>
          <p>{email}</p>
        </div>
      </div>
      {automatic ? (
        <>
          <p>{mail}</p>
          <p className={styles.note}>
            Single use · Expires {new Date(expiresAt).toLocaleString("en-GB")}
          </p>
        </>
      ) : ready ? (
        <>
          <p>
            {mail ||
              "No invitation email was sent. Share this private link only with the address above."}
          </p>
          <CopyLink
            invitation
            url={new URL(invitation.invitationUrl!, location.origin).href}
            onCopied={onCopied}
          />
          <p className={styles.note}>
            Expires{" "}
            {new Date(expiresAt).toLocaleString("en-GB", {
              dateStyle: "medium",
              timeStyle: "short",
            })}{" "}
            · Single use
          </p>
          <p>
            The recipient opens the link and enters the invited email.
            Cloudflare sends a sign-in code when they request it. After sign-in,
            choose <strong>Accept invitation</strong>.
          </p>
          <p className={styles.note}>
            Testing another account? Open the link in a private window.
          </p>
        </>
      ) : needsLink ? (
        <p>
          Check this invitation in People &amp; access. Choose Reissue if you
          need a new link. The previous link will stop working.
        </p>
      ) : (
        <>
          <p>
            The invitation is saved. Cloudflare hasn’t confirmed sign-in for
            this address yet. {mail || "No invitation email was sent."}
          </p>
          {error && <p role="alert">{error}</p>}
          <Button type="button" onClick={retry} disabled={busy}>
            <RefreshCw size={16} aria-hidden />
            {busy ? "Checking access…" : "Retry sign-in setup"}
          </Button>
          <p className={styles.note}>
            Retry keeps the same link.{" "}
            {!mail &&
              "If you close this window before copying it, choose Reissue in People & access when sign-in is ready."}
          </p>
        </>
      )}
    </section>
  );
}
