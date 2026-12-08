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
import { mountReader, type Corpus, type ParahChunk, type SurahRow } from "../reader/reader-runtime";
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
type Catalog = { surahs: Array<{ n:number; name:string; urdu:string; meaning:string; count:number; type:string; bismillah:number }>; parahRanges:number[][] };
const dbOpen = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const req = indexedDB.open("quran-parah-cache", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("parah");
  req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
});
async function cachedParah(n:number): Promise<ParahChunk | null> {
  try { const db=await dbOpen(); return await new Promise((resolve,reject)=>{ const r=db.transaction("parah").objectStore("parah").get(n); r.onsuccess=()=>resolve(r.result||null); r.onerror=()=>reject(r.error); }); } catch { return null; }
}
async function saveParah(chunk:ParahChunk): Promise<void> {
  try { const db=await dbOpen(); await new Promise<void>((resolve,reject)=>{ const tx=db.transaction("parah","readwrite"); tx.objectStore("parah").put(chunk,chunk.parah); tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error); }); } catch { /* storage can be unavailable in private mode */ }
}
async function loadParah(n:number): Promise<ParahChunk> {
  const saved=await cachedParah(n); if(saved) return saved;
  const res=await fetch(`/quran/quran-parah-${n}.json`,{cache:"force-cache"});
  if(!res.ok) throw new Error(`پارہ ${n} لوڈ نہیں ہو سکا۔`);
  const chunk=await res.json() as ParahChunk; await saveParah(chunk); return chunk;
}
async function loadInitial(): Promise<{ corpus:Corpus; catalog:Catalog; first:ParahChunk }> {
  const [catalogRes, first] = await Promise.all([
    fetch("/quran/catalog.json",{cache:"force-cache"}), loadParah(1),
  ]);
  if(!catalogRes.ok) throw new Error("قرآن کی فہرست لوڈ نہیں ہو سکی۔");
  const catalog=await catalogRes.json() as Catalog;
  const surahs=catalog.surahs.map(s=>[s.n,s.name,s.urdu,s.meaning,s.count,s.type,s.bismillah,Array(s.count)] as SurahRow);
  const pashto:Record<string,string[]>={};
  for(const [sn,ay,ar,ur,ps] of first.ayahs){ surahs[sn-1][7][ay-1]=[ar,ur]; (pashto[sn] ||= [])[ay-1]=ps; }
  return { corpus:{surahs,pashto},catalog,first };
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
        const { corpus, first } = await loadInitial();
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
        const chunks = new Map<number, ParahChunk>([[1, first]]);
        const pendingChunks = new Map<number, Promise<ParahChunk>>();
        mountReader(corpus, root, async (n) => {
          const known=chunks.get(n); if(known) return known;
          const pending=pendingChunks.get(n); if(pending) return pending;
          const request=loadParah(n).then(loaded=>{chunks.set(n,loaded);pendingChunks.delete(n);return loaded;},error=>{pendingChunks.delete(n);throw error;});
          pendingChunks.set(n,request); return request;
        });
        if (cancelled) return;
        mountedRef.current = true;
        setStatus("ready");
        if (account.user) pushRef.current();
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

  // The header wraps to a second row when the install/account chips don't fit,
  // so sticky offsets below it must follow its real height.
  useEffect(() => {
    if (status !== "ready") return;
    const header = mountRef.current?.querySelector<HTMLElement>("header.top");
    if (!header) return;
    const rootStyle = document.documentElement.style;
    const observer = new ResizeObserver(() => {
      rootStyle.setProperty("--top-h", `${Math.ceil(header.getBoundingClientRect().height)}px`);
    });
    observer.observe(header);
    return () => {
      observer.disconnect();
      rootStyle.removeProperty("--top-h");
    };
  }, [status]);

  return (
    <div className="reader-shell">
      <div ref={mountRef} id="quran-reader-root" />

      {status === "loading" && (
        <div className="reader-sabaq-skeleton" role="status" aria-label="موجودہ سبق لوڈ ہو رہا ہے" />
      )}
      {status === "error" && (
        <div
          className="reader-splash reader-splash-error"
          role="alert"
          aria-live="polite"
        >
          <div className="reader-splash-mark">قرآنِ کریم</div>
          <p>{error}</p>
          <button type="button" onClick={() => {
            setError("");
            setStatus("loading");
            setRetryCount((n) => n + 1);
          }}>
            دوبارہ کوشش کریں
          </button>
        </div>
      )}

      {status === "ready" && <InstallButton />}
      {status === "ready" && <AccountChip />}
    </div>
  );
}
