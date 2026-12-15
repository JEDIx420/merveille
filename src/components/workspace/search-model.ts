import type { TaskRef } from "./task-panel";

export type WorkResult = {
  id: string;
  name: string;
  detail: string;
} & ({ task: TaskRef; url?: never } | { url: string; task?: never });

export function findWork(items: WorkResult[], query: string) {
  const term = query.toLowerCase().trim();
  const matches = items.flatMap((item) => {
    const name = item.name.toLowerCase();
    const detail = item.detail.toLowerCase();
    const score = !term
      ? 0
      : name === term
        ? 5
        : !item.task && detail === term
          ? 4
          : name.startsWith(term)
            ? 3
            : name.includes(term)
              ? 2
              : (name + " " + detail).includes(term)
                ? 1
                : -1;
    return score < 0 ? [] : [{ item, score }];
  });
  matches.sort((a, b) => b.score - a.score);
  // Reserve room for both kinds when browsing. A search always prioritises exact hits.
  const top = matches.slice(0, 12);
  if (!term && top.length === 12) {
    const tasks = matches.filter((m) => m.item.task);
    const projects = matches.filter((m) => !m.item.task);
    const slots = Math.min(projects.length, Math.max(6, 12 - tasks.length));
    top.splice(
      0,
      12,
      ...projects.slice(0, slots),
      ...tasks.slice(0, 12 - slots),
    );
  }
  const firstIsTask = !!top[0]?.item.task;
  return {
    count: matches.length,
    rows: top
      .map((m) => m.item)
      .sort(
        (a, b) =>
          Number(!!b.task === firstIsTask) - Number(!!a.task === firstIsTask),
      ),
  };
}
