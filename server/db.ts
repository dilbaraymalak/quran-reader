// ── AGENT-OWNED: business data-access ────────────────────────────────────────
// Write the app's queries here using the shared `db` handle + Drizzle. Keep raw
// SQL/ORM here (not in routers) so procedures stay thin. Example (items) shows
// the expected owner-scoping pattern — every query is filtered by the current
// user so one user can't touch another's rows.
import { eq } from "drizzle-orm";
import { db } from "./_core/db";
import { userPreferences } from "../drizzle/schema";
import type { ReaderData } from "../shared/types";

/** The signed-in reader's saved preferences, or null if they have none yet. */
export async function getPreferences(userId: string) {
  const [row] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return row ?? null;
}

/** The full preference payload the reader syncs. */
export interface PreferencesInput {
  theme: "light" | "dark";
  arabicSize: number; // rem × 100
  urduSize: number;
  pashtoSize: number;
  pashtoVisible: boolean;
  reciter: string;
  pauseSeconds: number;
  continueSurah: number | null;
  continueVerse: number | null;
  readerData?: ReaderData;
}

/**
 * Create or replace the caller's preference row.
 *
 * One statement, so it is atomic without a transaction: the UNIQUE index on
 * `user_id` makes `onConflictDoUpdate` the idempotent upsert, and replacing
 * every column means a save always reflects exactly what the reader last chose
 * rather than merging with a stale row.
 */
export async function savePreferences(userId: string, input: PreferencesInput) {
  const [row] = await db
    .insert(userPreferences)
    .values({ userId, ...input })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: {
        theme: input.theme,
        arabicSize: input.arabicSize,
        urduSize: input.urduSize,
        pashtoSize: input.pashtoSize,
        pashtoVisible: input.pashtoVisible,
        reciter: input.reciter,
        pauseSeconds: input.pauseSeconds,
        continueSurah: input.continueSurah,
        continueVerse: input.continueVerse,
        ...(input.readerData ? { readerData: input.readerData } : {}),
        updatedAt: new Date(),
      },
    })
    .returning();
  return row;
}
