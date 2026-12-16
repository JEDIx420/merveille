"use client";
import { use } from "react";
import { useSession } from "@/components/session";
import { canReadInternalNotes } from "@/server/auth/policy";
import InternalProjectOverview from "@/features/internal-project-overview";
import { ClientOverview } from "@/features/client-overview";

export default function ProjectOverview({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { principal } = useSession();
  if (!principal) return null;
  return canReadInternalNotes(principal, id) ? (
    <InternalProjectOverview params={params} />
  ) : (
    <ClientOverview key={principal.id + ":" + id} projectId={id} />
  );
}
