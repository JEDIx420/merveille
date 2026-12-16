type Participant = { id: string; name: string; roles: string[] };

export function projectClients(participants: Participant[]) {
  return participants
    .filter(
      ({ roles }) =>
        roles.includes("MAIN_CLIENT") || roles.includes("CLIENT_REP"),
    )
    .map(({ id, name, roles }) => ({
      id,
      name,
      role: roles.includes("MAIN_CLIENT")
        ? "Main client"
        : "Client representative",
    }));
}

// The same canonical route resolves permissions at sign-in. Never forward a
// staff tab, task query, fragment, or the URL of a private file to the client.
export function projectOverviewUrl(origin: string, projectId: string) {
  return new URL(`/projects/${encodeURIComponent(projectId)}/overview`, origin)
    .href;
}

export function clientInvitation(
  projectId: string,
  name: string,
  email: string,
) {
  return {
    email: email.trim(),
    displayName: name.trim(),
    roles: [],
    projects: [
      {
        projectId,
        roles: ["CLIENT_REP" as const],
        financeAccess: false,
        financeAuthor: false,
        invoiceIssue: false,
        contractualAuthority: false,
      },
    ],
    confirmElevation: false,
  };
}
