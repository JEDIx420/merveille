/** Names match the theme's accessible pairs of foreground and surface colors. */
export const categoryColors = [
  "orchard", "coral", "apricot", "honey",
  "citrine", "sage", "teal", "lagoon",
  "sky", "blue", "indigo", "dusk",
  "lavender", "orchid", "rose", "slate",
] as const;
export type CategoryColor = (typeof categoryColors)[number];
export type ProjectCategory = { name: string; color: CategoryColor };

export function parseProjectCategory(value: unknown): ProjectCategory | null {
  if (!value || typeof value !== "object") return null;
  const { name, color } = value as Partial<ProjectCategory>;
  if (
    typeof name !== "string" ||
    name.length > 40 ||
    !name.trim() ||
    /[\u0000-\u001f\u007f]/.test(name) ||
    !color ||
    !categoryColors.includes(color)
  )
    return null;
  return { name: name.trim().replace(/\s+/g, " "), color };
}
