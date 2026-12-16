import { useEffect } from "react";

// iOS can pan the visual viewport without resizing the layout viewport.
// Keep fixed dialogs inside the usable rectangle while the keyboard is up.
export function useMobileViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const mobile = matchMedia("(max-width: 1023px)");
    const root = document.documentElement;
    const clear = () => {
      delete root.dataset.keyboard;
      root.style.removeProperty("--visual-height");
      root.style.removeProperty("--visual-top");
    };
    const update = () => {
      if (
        !mobile.matches ||
        viewport.scale > 1.05 ||
        window.innerHeight - viewport.height < 100
      ) {
        if (root.hasAttribute("data-keyboard")) clear();
        return;
      }
      // A tap blurs the input before the button receives its click. Keep the
      // target still until the viewport itself expands again.
      if (
        !root.hasAttribute("data-keyboard") &&
        !document.activeElement?.matches(
          'input, textarea, [contenteditable="true"]',
        )
      )
        return;
      root.dataset.keyboard = "true";
      root.style.setProperty("--visual-height", viewport.height + "px");
      root.style.setProperty("--visual-top", viewport.offsetTop + "px");
    };
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    mobile.addEventListener("change", update);
    document.addEventListener("focusin", update);
    return () => {
      clear();
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      mobile.removeEventListener("change", update);
      document.removeEventListener("focusin", update);
    };
  }, []);
}
