import { labels } from "./studio/definitions";
export function taskExtras(input: { checklist?: unknown; labels?: unknown }) {
  const checklist = input.checklist ?? [],
    selected = input.labels ?? [];
  if (
    !Array.isArray(checklist) ||
    checklist.length > 20 ||
    checklist.some((v) => typeof v !== "string" || !v.trim() || v.length > 200)
  )
    throw new Error("Use up to 20 checklist items of 200 characters each.");
  if (
    !Array.isArray(selected) ||
    selected.length > labels.length ||
    selected.some((v) => !labels.includes(v))
  )
    throw new Error("Choose supported task labels.");
  return {
    checklist: checklist.map((v) => v.trim()) as string[],
    labels: [...new Set(selected)] as string[],
  };
}
