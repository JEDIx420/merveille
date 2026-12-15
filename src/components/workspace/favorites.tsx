"use client";
import { useEffect, useState } from "react";
import styles from "../shell.module.css";
import { Star } from "lucide-react";
import Link from "next/link";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import { readResponse } from "@/components/ui";
export function FavoriteProjects() {
  const { principal, readWorkspace } = useSession();
  const internal = (id: string) =>
    hasCapability(principal, "ADMIN") ||
    hasCapability(principal, "OWNER") ||
    principal?.projectMemberships.some(
      (m) =>
        m.projectId === id &&
        (m.roles || [m.projectRole]).some((r) =>
          ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r || ""),
        ),
    );
  const [projects, setProjects] = useState<any[]>([]);
  useEffect(() => {
    const load = () =>
      Promise.all([
        fetch("/api/workspace").then(readResponse),
        readWorkspace("/api/projects"),
      ])
        .then(([p, d]) =>
          setProjects(
            (d.projects || []).filter((x: any) => p.favorites?.includes(x.id)),
          ),
        )
        .catch(() => {});
    load();
    window.addEventListener("workspace:preferences", load);
    return () => window.removeEventListener("workspace:preferences", load);
  }, [readWorkspace]);
  if (!projects.length) return null;
  return (
    <nav aria-label="Favorite projects" className={styles.favorites}>
      <small>Favorites</small>
      {projects.map((p) => (
        <Link
          key={p.id}
          href={`/projects/${p.id}/${internal(p.id) ? "tasks" : "overview"}`}
        >
          <Star size={15} aria-hidden="true" />{p.code} · {p.name}
        </Link>
      ))}
    </nav>
  );
}
