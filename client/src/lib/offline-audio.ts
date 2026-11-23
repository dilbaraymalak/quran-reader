export type AudioRow = { id: string; surah: number; ayah: number; reciter: string; blob: Blob; bytes: number };
const DB_NAME = "quran-offline-media-v1";
const STORE = "audio";
let dbPromise: Promise<IDBDatabase> | undefined;
function db(): Promise<IDBDatabase> {
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}
function key(surah: number, ayah: number, reciter: string) { return `${reciter}:${surah}:${ayah}`; }
export async function getOfflineAudio(surah: number, ayah: number, reciter: string): Promise<Blob | null> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE).objectStore(STORE).get(key(surah, ayah, reciter));
    request.onsuccess = () => resolve((request.result as AudioRow | undefined)?.blob || null);
    request.onerror = () => reject(request.error);
  });
}
async function put(row: AudioRow): Promise<void> {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    const request = database.transaction(STORE, "readwrite").objectStore(STORE).put(row);
    request.onsuccess = () => resolve(); request.onerror = () => reject(request.error);
  });
}
export async function listOfflineAudio(): Promise<AudioRow[]> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE).objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result as AudioRow[]); request.onerror = () => reject(request.error);
  });
}
export async function clearOfflineAudio(): Promise<void> {
  const database = await db();
  await new Promise<void>((resolve, reject) => {
    const request = database.transaction(STORE, "readwrite").objectStore(STORE).clear();
    request.onsuccess = () => resolve(); request.onerror = () => reject(request.error);
  });
}
export function offlineAudioKey(surah: number, ayah: number, reciter: string) { return key(surah, ayah, reciter); }

export async function downloadAudioRange(
  references: Array<{ surah: number; ayah: number }>, reciter: string,
  progress: (state: { completed: number; total: number; bytes: number }) => void,
): Promise<void> {
  const rows = await listOfflineAudio();
  const existing = new Set(rows.map((row) => row.id));
  let completed = 0, bytes = 0;
  const total = references.length;
  for (const { surah, ayah } of references) {
    const id = key(surah, ayah, reciter);
    if (existing.has(id)) { completed++; progress({ completed, total, bytes }); continue; }
    const padded = `${String(surah).padStart(3, "0")}${String(ayah).padStart(3, "0")}`;
    const numeric = surah * 1000 + ayah;
    const urls = [`https://everyayah.com/data/${reciter}/${padded}.mp3`, `https://cdn.islamic.network/quran/audio/128/ar.alafasy/${numeric}.mp3`];
    let blob: Blob | null = null;
    for (const url of urls) {
      try { const response = await fetch(url); if (!response.ok) continue; blob = await response.blob(); if (blob.size) break; }
      catch { /* try the alternate source */ }
    }
    if (!blob) throw new Error(`Could not download audio for ${surah}:${ayah}. Check your connection and try again.`);
    await put({ id, surah, ayah, reciter, blob, bytes: blob.size });
    bytes += blob.size; completed++; progress({ completed, total, bytes });
    if (completed % 12 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
