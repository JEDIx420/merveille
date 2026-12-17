// Runs before the Next.js runtime. A failed main script cannot run React's
// session timeout or render an error boundary. Only the initial workspace
// placeholder can trigger recovery, never an editor or invitation form.
export const launchGuard = `(() => {
  const key = "studio:launch-retry";
  let timer, stopped = false, scriptFailed = false;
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
      const attempts = Number(sessionStorage.getItem(key));
      // A brief disruption can affect both the launch and its first retry.
      // Give explicit script failures one longer backoff. Stalls retry once.
      if (attempts === 0 || (attempts === 1 && scriptFailed)) {
        sessionStorage.setItem(key, String(attempts + 1));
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
      scriptFailed = true;
      let delay = 1200;
      try { if (sessionStorage.getItem(key)) delay = 4000; } catch {}
      timer = setTimeout(recover, delay);
    }
  }
  window.addEventListener("studio:mounted", mounted, {once:true});
  window.addEventListener("error", failed, true);
  timer = setTimeout(recover, 14000);
})();`;
