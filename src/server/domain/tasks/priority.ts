import { AuthorizationError } from "@/server/auth/policy";

/** Validate API/import input as well as native-select values before any mutation. */
export function assertTaskPriority(value: unknown) {
  if (
    value !== undefined &&
    (typeof value !== "string" ||
      !["LOW", "MEDIUM", "HIGH", "URGENT"].includes(value))
  )
    throw new AuthorizationError(
      "Choose a valid task priority.",
      "INVALID_INPUT",
    );
}
