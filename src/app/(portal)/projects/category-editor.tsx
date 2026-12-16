"use client";
import { useState } from "react";
import { Button, Dialog, Field, readResponse } from "@/components/ui";
import {
  categoryColors,
  type ProjectCategory,
  type CategoryColor,
} from "@/shared/project-category";
import styles from "./portfolio.module.css";

export type CategorizedProject = {
  id: string;
  name: string;
  category?: ProjectCategory | null;
};

export function categoryKey(name: string) {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function categoriesFor(projects: CategorizedProject[]) {
  const categories = new Map<string, ProjectCategory>();
  for (const { category } of projects)
    if (category) categories.set(categoryKey(category.name), category);
  return [...categories.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function CategoryEditor({
  project,
  existing,
  onClose,
  onSave,
}: {
  project: CategorizedProject;
  existing: ProjectCategory[];
  onClose: () => void;
  onSave: (category: ProjectCategory | null) => void;
}) {
  const [name, setName] = useState(project.category?.name ?? "");
  const [color, setColor] = useState<CategoryColor>(
    project.category?.color ?? "teal",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const match = existing.find(
    (item) => categoryKey(item.name) === categoryKey(name),
  );

  async function save(category: ProjectCategory | null) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await readResponse(
        await fetch("/api/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "project-category",
            projectId: project.id,
            category,
          }),
        }),
      );
      onSave(result.category);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not save this category. Try again.",
      );
      setSaving(false);
    }
  }

  return (
    <Dialog title="Project category" onClose={() => !saving && onClose()}>
      <form
        className={styles.categoryForm}
        onSubmit={(e) => {
          e.preventDefault();
          void save(match ?? { name, color });
        }}
      >
        <div>
          <strong>{project.name}</strong>
          <p>Only you see these categories, on Projects and Home.</p>
        </div>
        {existing.length > 0 && (
          <div className={styles.choices}>
            {existing.map((item) => (
              <button
                type="button"
                key={item.name}
                className={styles.category}
                data-tone={item.color}
                aria-pressed={item === match}
                disabled={saving}
                onClick={() => {
                  setName(item.name);
                  setColor(item.color);
                }}
              >
                {item.name}
              </button>
            ))}
          </div>
        )}
        <Field label="Category name">
          <input
            value={name}
            required
            disabled={saving}
            placeholder="e.g. Residential"
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {match ? (
          <p className={styles.category} data-tone={match.color}>
            Uses the {match.color} color from your existing category.
          </p>
        ) : (
          <fieldset className={styles.palette} disabled={saving}>
            <legend>Color</legend>
            {categoryColors.map((tone) => (
              <label key={tone} className={styles.category} data-tone={tone}>
                <input
                  type="radio"
                  name="color"
                  value={tone}
                  checked={color === tone}
                  onChange={() => setColor(tone)}
                />
                {tone}
              </label>
            ))}
          </fieldset>
        )}
        {error && <p role="alert">{error}</p>}
        <div className={styles.choices}>
          {project.category && (
            <Button
              type="button"
              secondary
              disabled={saving}
              onClick={() => save(null)}
            >
              Remove category
            </Button>
          )}
          <Button type="submit" disabled={saving || !name.trim()}>
            {saving ? "Saving…" : "Save category"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
