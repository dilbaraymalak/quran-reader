"use client";
// Install button + offline badge, rendered into the reader's own top bar.
//
// Three states, and each one is honest about what it can do:
//   • installable  — the browser fired `beforeinstallprompt`, so a real
//                    install dialog can be opened. Button shown.
//   • iOS          — Safari never fires that event, so the button cannot
//                    install anything. Instead it shows the two taps the user
//                    must make themselves. No fake "installing…" state.
//   • installed    — running standalone; nothing to offer, nothing shown.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { isStandalone, onInstallAvailable, probeReachable, promptInstall } from "@/lib/pwa";

function isIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && "ontouchend" in document);
  const webkit = /WebKit/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return iOS && webkit;
}

export default function InstallButton() {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [available, setAvailable] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [iosHint, setIosHint] = useState(false);
  const [offline, setOffline] = useState(false);
  const tries = useRef(0);

  // The reader injects its header after mount, so the slot is looked up after
  // a render rather than during one.
  useEffect(() => {
    const find = () => {
      const el = document.getElementById("pwaWrap");
      if (el) {
        setHost(el);
        return true;
      }
      return false;
    };
    if (find()) return;
    let raf = 0;
    const tick = () => {
      if (find() || tries.current++ > 120) return;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    setInstalled(isStandalone());
    const off = onInstallAvailable(setAvailable);
    const onInstalled = () => setInstalled(true);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      off();
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Reachability, so the reader is told plainly when it is reading from the
  // cache rather than leaving them to wonder why sync is not happening.
  // `navigator.onLine` alone is not enough — see probeReachable.
  useEffect(() => {
    let alive = true;
    const check = async () => {
      const ok = await probeReachable();
      if (alive) setOffline(!ok);
    };
    check();
    const onOnline = () => check();
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    // Re-probe when the tab is brought back: a phone that lost signal in a
    // tunnel and regained it fires no event on some browsers.
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(check, 30000);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const install = async () => {
    const outcome = await promptInstall();
    if (outcome === "accepted") setInstalled(true);
  };

  const showInstall = !installed && (available || isIosSafari());

  if (!host) return null;

  const node = (
    <div className="pwa">
      {offline && (
        <span className="pwa-offline" role="status" title="انٹرنیٹ نہیں — محفوظ شدہ قرآن پڑھا جا رہا ہے">
          <span className="pwa-offline-dot" aria-hidden="true" />
          آف لائن
        </span>
      )}

      {showInstall && (
        <div className="pwa-install-wrap">
          <button
            type="button"
            className="pwa-install"
            onClick={() => (available ? install() : setIosHint((v) => !v))}
            aria-expanded={iosHint}
            title="ایپ کی طرح انسٹال کریں"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3v11" />
              <path d="M8 10l4 4 4-4" />
              <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
            </svg>
            <span>انسٹال کریں</span>
          </button>

          {iosHint && (
            <div className="pwa-hint" role="dialog" aria-label="آئی فون پر انسٹال کرنے کا طریقہ">
              <b>آئی فون پر انسٹال</b>
              <p>
                سفاری میں نیچے <b>Share</b> کا نشان دبائیں، پھر <b>Add to Home Screen</b> منتخب کریں۔
              </p>
              <button type="button" className="pwa-hint-close" onClick={() => setIosHint(false)}>
                بند کریں
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return createPortal(node, host);
}
