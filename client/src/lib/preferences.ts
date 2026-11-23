"use client";
// ─────────────────────────────────────────────────────────────────────────────
// The bridge between the reader and a signed-in account.
//
// The reader's logic is a verbatim port of the single-file page, so it reads
// and writes localStorage directly. That is deliberately left alone. Sync works
// around it with two narrow seams:
//
//   1. IN  — before the reader mounts, the account's row is written into
//            localStorage (`seedLocalPreferences`). The reader's own boot code
//            then reads it exactly as it always has, so there is no second
//            apply path to keep in sync.
//   2. OUT — `localStorage.setItem` is wrapped once (`installLocalStorageHook`),
//            so every preference the reader saves notifies the app, which
//            debounces an upsert. The reader never learns it is being synced.
//
// The inventory of keys is the single place that knows where the reader keeps
// its settings; the reader's own key strings are never edited.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useRef } from "react";
import { trpc } from "@/_core/trpc";
import { useAuth } from "@/_core/useAuth";
import type { Preferences } from "@shared/constants";
import { EMPTY_READER_DATA, type ReaderData } from "@shared/types";

export const LS = {
  theme: "quran-theme",
  arabicSize: "quran-ar",
  urduSize: "quran-ur",
  pashtoSize: "quran-ps",
  pashtoVisible: "quran-ps-on",
  reciter: "quran-reciter",
  pauseSeconds: "quran-ur-pause",
  position: "quran-pos",
} as const;

/** The exact set of keys the reader uses for preferences (not bookmarks etc.). */
const PREF_KEYS: string[] = Object.values(LS);
const READER_DATA_KEYS = ["quran-bookmarks", "quran-last-bookmark", "quran-favorites", "quran-pro-daily", "quran-ayah-notes", "quran-ayah-highlights"];
const SYNC_KEYS = [...PREF_KEYS, ...READER_DATA_KEYS];

/** rem×100 -> the "2.05" form the reader's parseFloat() reads back. */
export function toRemString(n: number): string {
  return (n / 100).toFixed(2).replace(/\.?0+$/, "");
}

/** Read the reader's current preferences out of localStorage. */
export function readLocalPreferences(): Preferences {
  const get = (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  };
  const remToInt = (k: string, fallback: number) => {
    const v = parseFloat(get(k) ?? "");
    return Number.isFinite(v) ? Math.round(v * 100) : fallback;
  };

  // The reader stores its reading position as JSON; tolerate a missing or
  // corrupt value rather than failing the whole save.
  let pos: { n?: unknown; v?: unknown } | null = null;
  try {
    pos = JSON.parse(get(LS.position) ?? "null");
  } catch {
    pos = null;
  }
  const asInt = (x: unknown, min: number, max: number) => {
    const n = typeof x === "number" ? Math.round(x) : NaN;
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };

  const pause = Math.round(parseFloat(get(LS.pauseSeconds) ?? ""));

  return {
    theme: get(LS.theme) === "dark" ? "dark" : "light",
    arabicSize: remToInt(LS.arabicSize, 205),
    urduSize: remToInt(LS.urduSize, 122),
    pashtoSize: remToInt(LS.pashtoSize, 116),
    // The reader's own default is OFF (it checks `=== '1'`), so an absent key
    // must mean hidden. Defaulting this to true would save "shown" for a new
    // account while the page renders it hidden — a silent drift on first sync.
    pashtoVisible: get(LS.pashtoVisible) === "1",
    reciter: get(LS.reciter) ?? "Alafasy_128kbps",
    pauseSeconds: Number.isFinite(pause) ? Math.min(10, Math.max(0, pause)) : 2,
    continueSurah: asInt(pos?.n, 1, 114),
    continueVerse: asInt(pos?.v, 1, 286),
  };
}

/**
 * Write a saved preference set into localStorage BEFORE the reader boots.
 *
 * Called only when the account has a row: an account with no saved row must
 * not clobber the local settings of someone who has been reading signed out,
 * so absence means "keep what is on this device".
 */
export function seedLocalPreferences(prefs: Preferences): void {
  try {
    localStorage.setItem(LS.theme, prefs.theme);
    localStorage.setItem(LS.arabicSize, toRemString(prefs.arabicSize));
    localStorage.setItem(LS.urduSize, toRemString(prefs.urduSize));
    localStorage.setItem(LS.pashtoSize, toRemString(prefs.pashtoSize));
    localStorage.setItem(LS.pashtoVisible, prefs.pashtoVisible ? "1" : "0");
    localStorage.setItem(LS.reciter, prefs.reciter);
    localStorage.setItem(LS.pauseSeconds, String(prefs.pauseSeconds));
    if (prefs.continueSurah && prefs.continueVerse) {
      localStorage.setItem(
        LS.position,
        JSON.stringify({ n: prefs.continueSurah, v: prefs.continueVerse, t: Date.now() }),
      );
    }
  } catch {
    // Private-mode / storage-disabled browsers: the reader still works, it just
    // will not remember anything. Not worth failing the page over.
  }
}

function parseStored<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function readLocalReaderData(): ReaderData {
  const rawBookmarks = parseStored<unknown>("quran-bookmarks", []);
  const rawLast = parseStored<unknown>("quran-last-bookmark", null);
  const rawFavorites = parseStored<unknown>("quran-favorites", []);
  const daily = parseStored<unknown>("quran-pro-daily", EMPTY_READER_DATA.daily);
  const rawNotes = parseStored<unknown>("quran-ayah-notes", {});
  const rawHighlights = parseStored<unknown>("quran-ayah-highlights", {});
  const validPosition = (value: unknown): value is { surah: number; ayah: number } =>
    !!value && typeof value === "object" && Number.isInteger((value as any).surah) &&
    Number.isInteger((value as any).ayah) && (value as any).surah >= 1 &&
    (value as any).surah <= 114 && (value as any).ayah >= 1 && (value as any).ayah <= 286;
  const record = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const dailyDays = record((daily as any)?.days);
  return {
    bookmarks: Array.isArray(rawBookmarks) ? rawBookmarks.filter(validPosition) : [],
    lastBookmark: validPosition(rawLast) ? rawLast : null,
    favorites: Array.isArray(rawFavorites) ? rawFavorites.filter((item) =>
      !!item && Number.isInteger((item as any).surah) && (item as any).surah >= 1 && (item as any).surah <= 114,
    ) as Array<{ surah: number }> : [],
    daily: { days: Object.fromEntries(Object.entries(dailyDays).filter((entry): entry is [string, string[]] =>
      /^\d{4}-\d{2}-\d{2}$/.test(entry[0]) && Array.isArray(entry[1]) && entry[1].every((v) => typeof v === "string" && /^\d{1,3}:\d{1,3}$/.test(v)),
    )) },
    notes: Object.fromEntries(Object.entries(record(rawNotes)).filter((entry): entry is [string, string] =>
      /^\d{1,3}:\d{1,3}$/.test(entry[0]) && typeof entry[1] === "string",
    )),
    highlights: Object.fromEntries(Object.entries(record(rawHighlights)).filter((entry): entry is [string, boolean] =>
      /^\d{1,3}:\d{1,3}$/.test(entry[0]) && typeof entry[1] === "boolean",
    )),
  };
}

export function hasReaderData(data: ReaderData): boolean {
  return data.bookmarks.length > 0 || data.lastBookmark !== null || data.favorites.length > 0 ||
    Object.keys(data.daily.days).length > 0 || Object.keys(data.notes).length > 0 || Object.keys(data.highlights).length > 0;
}

export function seedLocalReaderData(data: ReaderData): void {
  try {
    localStorage.setItem("quran-bookmarks", JSON.stringify(data.bookmarks));
    if (data.lastBookmark) localStorage.setItem("quran-last-bookmark", JSON.stringify(data.lastBookmark));
    else localStorage.removeItem("quran-last-bookmark");
    localStorage.setItem("quran-favorites", JSON.stringify(data.favorites));
    localStorage.setItem("quran-pro-daily", JSON.stringify(data.daily));
    localStorage.setItem("quran-ayah-notes", JSON.stringify(data.notes));
    localStorage.setItem("quran-ayah-highlights", JSON.stringify(data.highlights));
  } catch {
    // Private-mode / storage-disabled browsers still keep the reader usable.
  }
}

/**
 * Wrap localStorage.setItem once so anything the reader saves can be pushed.
 * Returns an uninstall function; safe to call repeatedly (it is idempotent).
 */
export function installLocalStorageHook(onPrefChange: () => void): () => void {
  const proto = Object.getPrototypeOf(localStorage) as Storage;
  const marker = "__quranHooked";
  const anyProto = proto as unknown as Record<string, unknown>;

  if (!anyProto[marker]) {
    const original = proto.setItem;
    proto.setItem = function (key: string, value: string) {
      original.call(this, key, value);
      if (SYNC_KEYS.includes(key)) {
        document.dispatchEvent(new CustomEvent("quran:prefchange", { detail: { key } }));
      }
    };
    anyProto[marker] = true;
  }

  const handler = () => onPrefChange();
  document.addEventListener("quran:prefchange", handler);
  return () => document.removeEventListener("quran:prefchange", handler);
}

/**
 * Fetches the account's row. `enabled` is driven by the caller so the query only
 * runs when a user is signed in.
 */
export function useRemotePreferences(enabled: boolean) {
  return trpc.preferences.get.useQuery(undefined, {
    enabled,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
    retry: false,
  });
}

/** Debounced writer for the signed-in reader's preferences. */
export function usePreferenceWriter() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mutation = trpc.preferences.save.useMutation();
  const mutationRef = useRef(mutation);
  mutationRef.current = mutation;

  const push = useCallback(() => {
    if (!user) return;
    if (timer.current) clearTimeout(timer.current);
    // 700 ms: long enough that dragging a font stepper writes once, short
    // enough that closing the tab right after a change still lands.
    timer.current = setTimeout(() => {
      mutationRef.current.mutate({ ...readLocalPreferences(), readerData: readLocalReaderData() }, {
        onSuccess: () => utils.preferences.get.invalidate(),
      });
    }, 700);
  }, [user, utils]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return push;
}
