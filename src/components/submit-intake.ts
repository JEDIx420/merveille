import { readResponse } from "./ui";

// Keep the key in memory only. On a lost response, retry the same submission
// without persisting personal data on a shared phone.
export async function submitIntake(
  path: "/api/leads" | "/api/enquiries",
  key: { current: string },
  fields: Record<string, unknown>,
) {
  key.current ||= crypto.randomUUID();
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...fields, requestKey: key.current }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error(
      "Couldn’t confirm the save. Reconnect and retry this form with the same details. The app will check for the first submission.",
    );
  }
  if (
    response.type === "opaqueredirect" ||
    response.status === 401 ||
    response.status === 403 ||
    response.headers.get("content-type")?.includes("text/html")
  )
    throw new Error(
      "Check your access. Sign in with your invited account in another tab, then retry this form.",
    );
  const result = await readResponse(response);
  if (!result.id)
    throw new Error(
      "Couldn’t confirm the save. Check Leads before trying again.",
    );
  key.current = "";
  return result;
}
