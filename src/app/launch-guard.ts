// Runs before the Next.js runtime. A failed main script cannot run React's
// session timeout or render an error boundary. Only the initial workspace
// placeholder can trigger recovery, never an editor or invitation form.
export const launchGuard = `(() => {
  const key = "studio:launch-retry";
  let timer, stopped = false;
  function stop() {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener("error", failed, true);
    window.removeEventListener("online", recover);
    window.removeEventListener("studio:mounted", mounted);
  }
  function mounted() {
    stop();
    delete document.documentElement.dataset.launchStalled;
    try { sessionStorage.removeItem(key); } catch {}
  }
  function recover() {
    if (stopped || !document.querySelector("[data-workspace-skeleton]")) return stop();
    if (!navigator.onLine) {
      document.documentElement.dataset.launchStalled = "true";
      window.addEventListener("online", recover, {once:true});
      return;
    }
    // Never loop if scripts remain blocked or storage isn't available.
    try {
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1");
        stop();
        location.reload();
        return;
      }
    } catch {}
    document.documentElement.dataset.launchStalled = "true";
  }
  function failed(event) {
    const el = event.target;
    if (el && el.tagName === "SCRIPT" && el.src &&
        el.src.startsWith(location.origin + "/_next/static/chunks/")) {
      clearTimeout(timer);
      timer = setTimeout(recover, 1200);
    }
  }
  window.addEventListener("studio:mounted", mounted, {once:true});
  window.addEventListener("error", failed, true);
  timer = setTimeout(recover, 14000);
})();`;
