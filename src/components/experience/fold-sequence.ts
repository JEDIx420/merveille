const completions = ["jade", "saffron", "butterfly", "sail"] as const;
const creations = ["plane", "dart"] as const;
export type CompletionFold = (typeof completions)[number];
export type CreationFold = (typeof creations)[number];
export type Fold = CompletionFold | CreationFold;

// Only the next design index is ephemeral tab state. No business or identity
// information is needed to vary artwork after a navigation or refresh.
function rotate<T extends Fold>(key: string, designs: readonly T[]) {
  let next: number | undefined;
  return () => {
    if (next === undefined) {
      next = 0;
      try {
        const index = Number(sessionStorage.getItem(key));
        if (Number.isInteger(index) && designs[index]) next = index;
      } catch {
        // Keep rotating in memory when browser storage is unavailable.
      }
    }
    const choice = designs[next];
    next = (next + 1) % designs.length;
    try {
      sessionStorage.setItem(key, String(next));
    } catch {
      // No storage is required for task feedback.
    }
    return choice;
  };
}
export const nextCompletion = rotate("merveille-fold", completions);
export const nextCreation = rotate("merveille-plane", creations);
export const nextPreview = rotate("merveille-fold-preview", completions);
