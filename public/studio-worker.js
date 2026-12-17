// Studio is online-only. Never store a response or retry a write. Only handle
// failed document navigations so a cold launch has a usable recovery screen.
async function openDocument(request) {
  // A Wi-Fi handoff can stall before any page script is available. Bound
  // time to headers only, leaving the streamed document free to finish.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    return await fetch(request, {signal: controller.signal});
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate" ||
      request.destination !== "document") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin ||
      /^\/(?:api|cdn-cgi|_next|auth)(?:\/|$)/.test(url.pathname)) return;
  event.respondWith(openDocument(request).catch(() => new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Reconnect to Merveille</title>
    <style>
      body{background:#19191b;color:#faf9f6;font:16px/1.5 system-ui;margin:0;display:grid;place-items:center;min-height:100dvh}
      main{width:min(82%,22rem)}small{color:#a1dfcd;font-weight:600}h1{font-size:1.7rem;letter-spacing:-.04em}
      p{color:#c8c9cc}button{margin-top:10px;padding:12px 24px;background:#a1dfcd;color:#132622;border:0;border-radius:32px;font:inherit;font-weight:600}
    </style></head><body><main><small>Merveille Studio</small><h1>Waiting for a connection</h1>
    <p>Check your internet connection to open your workspace. Studio will try again when you reconnect.</p>
    <button>Try again</button></main>
    <script>document.querySelector('button').onclick=()=>location.reload();window.addEventListener('online',()=>setTimeout(()=>location.reload(),350),{once:true})</script>
    </body></html>`,
    { status: 503, headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"
    }}
  )));
});
