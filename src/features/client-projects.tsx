"use client";
import Link from "next/link";
import { readResponse, useFeedback } from "@/components/ui";
import { useEffect, useState } from "react";
import { ArrowUpRight, Archive, Search, MapPin, Star } from "lucide-react";
import type { UserPrincipal } from "@/server/auth/principal";
import { hasCapability, canReadInternalNotes } from "@/server/auth/policy";
import { useSession } from "@/components/session";
import { LoadingState, ErrorState } from "@/components/ui";
import styles from "./client.module.css";

export function usesClientLibrary(user: UserPrincipal) {
  return (
    !user.intakeAccess &&
    !hasCapability(user, "ADMIN") &&
    !hasCapability(user, "OWNER") &&
    user.projectMemberships.some(
      (m) =>
        hasCapability(user, "MAIN_CLIENT", m.projectId) ||
        hasCapability(user, "CLIENT_REP", m.projectId),
    ) &&
    !user.projectMemberships.some(
      (m) =>
        canReadInternalNotes(user, m.projectId) ||
        hasCapability(user, "CONSULTANT", m.projectId),
    )
  );
}

export function stageLabel(stage?: string | null) {
  if (!stage) return "";
  return stage.includes("_")
    ? stage
        .replaceAll("_", " ")
        .toLowerCase()
        .replace(/^./, (c) => c.toUpperCase())
    : stage;
}
type Project = {
  id: string;
  name: string;
  stage?: string;
  code: string;
  site_location?: string;
  manager_name?: string;
};

export function ClientProjects() {
  const { principal, readWorkspace } = useSession();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [favorites, setFavorites] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const feedback = useFeedback();
  useEffect(() => {
    const controller = new AbortController();
    readWorkspace("/api/workspace", controller.signal)
      .then((p) => {
        if (!controller.signal.aborted && Array.isArray(p.favorites))
          setFavorites(p.favorites);
      })
      .catch(() => {}); // Optional shortcuts cannot hold up the project list.
    return () => controller.abort();
  }, [readWorkspace]);
  async function toggleFavorite(id: string) {
    if (!favorites || saving) return;
    setSaving(true);
    const next = favorites.includes(id)
      ? favorites.filter((f) => f !== id)
      : [...favorites, id];
    try {
      const prefs = await readResponse(
        await fetch("/api/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ favorites: next }),
        }),
      );
      setFavorites(prefs.favorites);
      window.dispatchEvent(new Event("workspace:preferences"));
    } catch {
      feedback.notify("Your favorites could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }
  const [search, setSearch] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setError("");
    readWorkspace("/api/projects", c.signal)
      .then((d) => {
        if (!c.signal.aborted) setProjects(d.projects || []);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [attempt, readWorkspace]);
  if (error)
    return <ErrorState message={error} retry={() => retry((n) => n + 1)} />;
  if (!projects)
    return <LoadingState label="Opening your projects…" variant="cards" />;
  const shown = projects.filter((p) =>
    [p.name, p.code, p.site_location]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const firstName = principal?.name?.trim().split(/\s+/)[0];
  return (
    <div className={styles.library}>
      <header>
        <div>
          <h1>Welcome{firstName ? ", " + firstName : ""}</h1>
          <p>
            {projects.length
              ? "Choose a project to see the latest plans, photos and decisions."
              : "Projects shared with you by Merveille Designs will appear here."}
          </p>
        </div>
        <Link href="/archive">
          <Archive size={16} />
          Archived projects
        </Link>
      </header>
      {projects.length > 4 && (
        <label className={styles.search}>
          <Search size={16} />
          <input
            aria-label="Find a project"
            type="search"
            placeholder="Name, code or location"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      )}
      <div className={styles.collection}>
        {shown.map((p) => (
          <div className={styles.tile} key={p.id}>
            <Link className={styles.cover} href={`/projects/${p.id}/overview`}>
              <div className={styles.front}>
                <span>{p.code}</span>
                <h2>{p.name}</h2>
                {p.site_location && (
                  <p>
                    <MapPin size={14} />
                    {p.site_location}
                  </p>
                )}
                <strong>
                  View project <ArrowUpRight size={16} />
                </strong>
              </div>
              <div className={styles.caption}>
                <span>{stageLabel(p.stage) || "Project overview"}</span>
                {p.manager_name && (
                  <span>Project manager · {p.manager_name}</span>
                )}
              </div>
            </Link>
            {favorites && (
              <button
                type="button"
                disabled={saving}
                className={styles.star}
                aria-label={"Favorite " + p.name}
                aria-pressed={favorites.includes(p.id)}
                onClick={() => toggleFavorite(p.id)}
              >
                <Star
                  size={18}
                  fill={favorites.includes(p.id) ? "currentColor" : "none"}
                />
              </button>
            )}
          </div>
        ))}
      </div>
      {!shown.length && (
        <p role="status">
          {projects.length
            ? "No projects match your search."
            : "If a project is missing, check that you signed in with the email address on your invitation."}
        </p>
      )}
      <Link href="/help?article=client-start">
        How to use your project space
      </Link>
    </div>
  );
}
