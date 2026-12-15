"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { UserRound, FolderOpen, ChevronRight } from "lucide-react";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import { canReadInternalNotes } from "@/server/auth/policy";
import {
  PageHeader,
  LoadingState,
  ErrorState,
  readResponse,
} from "@/components/ui";
import styles from "@/components/workspace/workspace.module.css";
export default function AutomationHub() {
  const { principal } = useSession();
  const [projects, setProjects] = useState<any[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const internal =
    !!principal &&
    (hasCapability(principal, "ADMIN") ||
      hasCapability(principal, "OWNER") ||
      principal.projectMemberships.some((m) =>
        (m.roles || [m.projectRole]).some((r) =>
          ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r || ""),
        ),
      ));
  async function load() {
    setLoading(true);
    try {
      const d = await readResponse(await fetch("/api/projects"));
      setProjects(d.projects || []);
      setError("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (internal) load();
    else setLoading(false);
  }, [internal]);
  if (!internal)
    return (
      <div className={styles.workspace}>
        <PageHeader title="Automations" />
        <p>Automations are available to internal workspace members.</p>
      </div>
    );
  const permitted = projects.filter(
    (p) => !p.is_archived && canReadInternalNotes(principal, p.id),
  );
  return (
    <div className={styles.workspace}>
      <PageHeader
        title="Automations"
        description="Choose where you want to work."
      />
      <Link className={styles.automationScope} href="/waiting/automations">
        <UserRound size={20} aria-hidden="true" />
        <div>
          <h2>My routines</h2>
          <p>Create a set of private tasks in one step with Run now.</p>
        </div>
        <ChevronRight size={18} aria-hidden="true" />
      </Link>
      <h2 className={styles.sectionTitle}>Project rules</h2>
      <p className={styles.muted}>
        Draft and test with your project team. Background execution is off.
      </p>
      {loading ? (
        <LoadingState label="Loading project scopes…" variant="cards" />
      ) : error ? (
        <ErrorState message={error} retry={load} />
      ) : permitted.length ? (
        <div className={styles.automationScopes}>
          {permitted.map((p) => (
            <Link
              key={p.id}
              className={styles.automationScope}
              href={`/projects/${p.id}/automations`}
            >
              <FolderOpen size={20} aria-hidden="true" />
              <div>
                <span className={styles.muted}>{p.code}</span>
                <h2>{p.name}</h2>
                <p>{p.stage}</p>
              </div>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          ))}
        </div>
      ) : (
        <p className={styles.muted}>
          Project rules appear here when you have an internal project
          assignment. You can start with a private routine.
        </p>
      )}
    </div>
  );
}
