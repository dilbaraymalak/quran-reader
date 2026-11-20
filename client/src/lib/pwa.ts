"use client";
// ─────────────────────────────────────────────────────────────────────────────
// PWA plumbing: service-worker registration, the install prompt, and the
// online/offline signal.
//
// The install prompt is the fiddly part. `beforeinstallprompt` fires ONCE, and
// only if the browser decides the app is installable — and it can fire before
// React has mounted anything. So the event is captured at module load (this
// file is imported from main.tsx, before the first render) and held until a
// component subscribes. Miss that window and the button never appears, which
// is the classic "install prompt doesn't show" bug.
// ─────────────────────────────────────────────────────────────────────────────

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferredPrompt: InstallPromptEvent | null = null;
const promptListeners = new Set<(available: boolean) => void>();

function notifyPrompt() {
  const available = deferredPrompt !== null;
  promptListeners.forEach((fn) => fn(available));
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    // Stop Chrome's own mini-infobar so the app can offer it in its own chrome,
    // in the reader's language and palette.
    e.preventDefault();
    deferredPrompt = e as InstallPromptEvent;
    notifyPrompt();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notifyPrompt();
  });
}

/** True when the app is already running as an installed app. */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    // iOS Safari predates display-mode and uses this non-standard flag.
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/** Subscribe to install-prompt availability. Returns an unsubscribe function. */
export function onInstallAvailable(fn: (available: boolean) => void): () => void {
  promptListeners.add(fn);
  fn(deferredPrompt !== null);
  return () => promptListeners.delete(fn);
}

/** Show the browser's install dialog. Resolves to the user's choice. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferredPrompt) return "unavailable";
  const evt = deferredPrompt;
  // The event is single-use: clear it before awaiting so a double click cannot
  // call prompt() twice (which throws).
  deferredPrompt = null;
  notifyPrompt();
  try {
    await evt.prompt();
    const choice = await evt.userChoice;
    return choice.outcome;
  } catch {
    return "dismissed";
  }
}

/** Register the service worker. Safe to call more than once. */
export function registerServiceWorker(): void {
  if (typeof window === "undefined") return;
  if (!("serviceWorker" in navigator)) return;

  // Registered in dev too, deliberately: the preview link IS the only way the
  // owner can try the install prompt and offline mode, and a PWA that cannot
  // be exercised before publishing is not verifiable. The worker's bypass list
  // (/@vite, /src, /node_modules, /@react-refresh) keeps HMR working — those
  // module URLs are never intercepted — and navigations are network-first, so
  // a dev reload always gets the current HTML.
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        // A new worker waiting means a new deploy is ready; activate it on the
        // next load rather than yanking the page out from under the reader.
        reg.addEventListener("updatefound", () => {
          const sw = reg.installing;
          if (!sw) return;
          sw.addEventListener("statechange", () => {
            if (sw.state === "installed" && navigator.serviceWorker.controller) {
              sw.postMessage({ type: "SKIP_WAITING" });
            }
          });
        });
      })
      .catch(() => {
        // Registration failing (private mode, unsupported browser) must never
        // break the reader — it just means no offline support.
      });
  });
}

/** Ask the worker to pre-cache the corpus once the reader has loaded it. */
export function warmCorpusCache(): void {
  if (typeof navigator === "undefined" || !navigator.serviceWorker?.controller) return;
  navigator.serviceWorker.controller.postMessage({ type: "CACHE_CORPUS" });
}

/**
 * Is the app actually able to reach its own server?
 *
 * `navigator.onLine` is not the answer: it reports whether the device has a
 * network adapter, so a phone on wifi with the server unreachable — or a
 * captive portal — reads as "online" while every request fails. That is
 * exactly the case where the reader is silently serving cached text and the
 * user deserves to be told. So this probes the app's own health endpoint and
 * treats a network error as offline.
 */
export async function probeReachable(timeoutMs = 4000): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch("/api/health", { signal: ctrl.signal, cache: "no-store" });
    clearTimeout(t);
    return res.ok;
  } catch {
    return false;
  }
}
