"use client";
// Mounts the ported reader and connects it to the account.
//
// The reader is imperative DOM code (it began as a standalone page), so React
// owns only the wrapper: loading/error states, the account chip, and the
// preference sync. The reader owns its own subtree untouched.
//
// Boot order matters and is the whole trick:
//   fetch account prefs -> seed localStorage -> mount the reader.
// Seeding first means the reader's own boot code reads the account's settings
// as if they had always been on this device. No second apply path, no flicker.
import { useEffect, useRef, useState } from "react";
import "../quran-reader.css";
// Presentation only: re-points the reader's palette at the emerald/gold theme
// and restyles its surfaces. Loaded after the reader's own sheet so it wins the
// cascade; it adds no markup and no behaviour.
import "../reader/luxury-theme.css";
import "../reader/reader-shell.css";
import "../reader/pwa.css";
import "../reader/pro-features.css";
import { mountReader, type Corpus } from "../reader/reader-runtime";
import {
  hasReaderData,
  installLocalStorageHook,
  readLocalReaderData,
  seedLocalPreferences,
  seedLocalReaderData,
  usePreferenceWriter,
  useRemotePreferences,
} from "@/lib/preferences";
import { useAuth } from "@/_core/useAuth";
import AccountChip from "@/components/AccountChip";
import InstallButton from "@/components/InstallButton";
import { warmCorpusCache } from "@/lib/pwa";

/**
 * Load the Quran corpus.
 *
 * A precompressed `corpus.json.gz` (1.0 MB vs 4.3 MB) is preferred, with the
 * plain copy as a guaranteed fallback — this one request gates the whole reader,
 * so it must never be able to blank the page.
 *
 * The subtlety: whether the `.gz` file arrives still compressed depends on the
 * host. If the server sets `Content-Encoding: gzip` the browser has ALREADY
 * inflated it, and piping that through DecompressionStream a second time throws.
 * So the payload is inspected rather than assumed: gzip's magic bytes (0x1f
 * 0x8b) mean "still compressed, inflate it"; anything else that parses as JSON
 * means "the transport already did it".
 */
async function fetchWithTimeout(url: string, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal, cache: "force-cache" });
  } finally {
    window.clearTimeout(timeout);
  }
}

async function loadCorpus(): Promise<Corpus> {
  try {
    const res = await fetchWithTimeout("/quran/corpus.json.gz");
    if (res.ok) {
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
      const isGzip = bytes[0] === 0x1f && bytes[1] === 0x8b;

      if (isGzip) {
        if (typeof DecompressionStream === "function") {
          const stream = new Response(buf).body!.pipeThrough(new DecompressionStream("gzip"));
          return JSON.parse(await new Response(stream).text()) as Corpus;
        }
        // No DecompressionStream: fall through to the plain copy below.
      } else {
        // Transport already inflated it.
        return JSON.parse(new TextDecoder().decode(buf)) as Corpus;
      }
    }
  } catch {
    // Anything at all went wrong — use the plain copy.
  }

  let res: Response;
  try {
    res = await fetchWithTimeout("/quran/corpus.json");
  } catch (e) {
    const detail = e instanceof DOMException && e.name === "AbortError"
      ? "قرآن کی مقامی معلومات لوڈ ہونے میں بہت وقت لگ رہا ہے۔"
      : "قرآن کی مقامی معلومات تک رسائی نہیں ہو سکی۔";
    throw new Error(`${detail} دوبارہ کوشش کریں۔`);
  }
  if (!res.ok) {
    throw new Error(`قرآن کی معلومات لوڈ نہیں ہو سکیں (HTTP ${res.status})۔`);
  }
  return (await res.json()) as Corpus;
}

export default function Reader() {
  const mountRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const { user, isLoading: authLoading } = useAuth();

  // Only fetch the account's row once we know someone is signed in.
  const remote = useRemotePreferences(!!user);
  const accountRef = useRef<{ user: typeof user; preferences: typeof remote.data }>({ user, preferences: remote.data });
  accountRef.current = { user, preferences: remote.data };
  const push = usePreferenceWriter();
  const pushRef = useRef(push);
  pushRef.current = push;

  useEffect(() => {
    if (mountedRef.current) return;
    // Resolve the session first, then the account row. Mounting before this
    // point lets local settings win a race against a slower preferences query.
    if (authLoading || (user && remote.isLoading)) return;
    let cancelled = false;

    (async () => {
      try {
        const corpus = await loadCorpus();
        if (!Array.isArray(corpus?.surahs) || corpus.surahs.length !== 114) {
          throw new Error("قرآن کی معلومات نامکمل ہیں — 114 سورتیں درکار ہیں۔");
        }
        if (cancelled) return;

        // Seed the account's saved settings BEFORE the reader reads them.
        // A user with no saved row keeps whatever is on this device.
        const account = accountRef.current;
        if (account.user && account.preferences) {
          seedLocalPreferences({
            theme: account.preferences.theme === "dark" ? "dark" : "light",
            arabicSize: account.preferences.arabicSize,
            urduSize: account.preferences.urduSize,
            pashtoSize: account.preferences.pashtoSize,
            pashtoVisible: account.preferences.pashtoVisible,
            reciter: account.preferences.reciter,
            pauseSeconds: account.preferences.pauseSeconds,
            continueSurah: account.preferences.continueSurah,
            continueVerse: account.preferences.continueVerse,
          });
          const localData = readLocalReaderData();
          const savedData = account.preferences.readerData;
          // A new account has an empty server row: preserve and upload data
          // already present on this device. Once the account has data, it is
          // authoritative so deleted items do not reappear from stale devices.
          seedLocalReaderData(hasReaderData(savedData) ? savedData : localData);
        }

        const root = mountRef.current;
        if (!root) throw new Error("ریڈر نہیں کھل سکا۔");
        mountReader(corpus, root);
        if (cancelled) return;
        mountedRef.current = true;
        setStatus("ready");
        if (account.user) pushRef.current();
        // The corpus is in memory now; ask the worker to keep a copy so the
        // next visit — and any offline visit — opens without a download.
        warmCorpusCache();
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
        setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
    };
    // Mount from local data without waiting for auth or remote preference sync.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryCount, authLoading, user?.id, remote.isLoading, remote.data, remote.isError]);

  // Push every preference the reader saves. Installed for the life of the page.
  useEffect(() => {
    return installLocalStorageHook(() => pushRef.current());
  }, []);

  return (
    <div className="reader-shell">
      <div ref={mountRef} id="quran-reader-root" />

      {status !== "ready" && (
        <div
          className={`reader-splash${status === "error" ? " reader-splash-error" : ""}`}
          role={status === "error" ? "alert" : "status"}
          aria-live="polite"
        >
          <div className="reader-splash-mark">قرآنِ کریم</div>
          {status === "loading" ? (
            <p>قرآنِ کریم لوڈ ہو رہا ہے…</p>
          ) : (
            <>
              <p>{error}</p>
              <button type="button" onClick={() => {
                setError("");
                setStatus("loading");
                setRetryCount((n) => n + 1);
              }}>
                دوبارہ کوشش کریں
              </button>
            </>
          )}
        </div>
      )}

      {status === "ready" && <InstallButton />}
      {status === "ready" && <AccountChip />}
    </div>
  );
}
