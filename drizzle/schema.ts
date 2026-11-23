import { pgTable, uuid, text, timestamp, index, bigint, integer, boolean, jsonb } from "drizzle-orm/pg-core";
import type { ReaderData } from "../shared/types";

// ─────────────────────────────────────────────────────────────────────────────
// SYSTEM TABLE — managed by the scaffold. The Agent MUST NOT redefine or drop
// the auth columns here; it only ADDS business tables below (DESIGN §5.1).
//
// `password_hash` is LOCAL-auth-only. It is deliberately confined to this table
// and to server/_core/auth.ts — it never appears in SessionUser or any tRPC
// output. A future SsoAuthProvider would leave it null and link identities via
// an external-subject column; business tables keep FK'ing users.id regardless,
// so switching auth providers needs no business-schema change.
// ─────────────────────────────────────────────────────────────────────────────
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"), // null for SSO-linked users (future)
  name: text("name"),
  role: text("role").notNull().default("user"), // 'user' | 'admin'
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const passwordResetTokens = pgTable("password_reset_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("password_reset_user_idx").on(t.userId), index("password_reset_expiry_idx").on(t.expiresAt)]);

// SYSTEM TABLE — managed by the scaffold, written by server/_core/storage.ts.
// The Agent MUST NOT redefine, rename or drop it: `_core` inserts into it, so a
// rename breaks `_core`. Rows are created by storageCommit() AFTER the upload
// landed, with size/contentType read back from object storage — never from the
// client — so a row cannot point at an object that does not exist AT COMMIT TIME.
//
// That guarantee can still go stale: the platform's owner-facing storage panel
// can delete the underlying object directly. It has no access to this app's
// database, so it cannot (and does not) delete the matching row here. A row
// existing is therefore NOT a guarantee its object still exists — treat a 404
// from `/app-storage/<key>` as an expected, handle-able case in the UI, not a
// bug. `/app-storage/<key>` is also unauthenticated (no session check), so the
// URL itself is the read capability — never store something there that must
// not leak to anyone who obtains the link.
export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Path relative to this app's storage prefix; served at /app-storage/<key>.
    key: text("key").notNull().unique(),
    // Nullable on purpose: a public "contact form with attachment" has no
    // logged-in uploader. set null (not cascade) on user delete — this table is
    // the app's ONLY index of its objects, so deleting the row would
    // permanently lose the ability to find the file.
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),                        // original filename, for display
    size: bigint("size", { mode: "number" }).notNull(),  // bigint: integer caps at ~2.1GB
    contentType: text("content_type"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("files_owner_idx").on(t.ownerId), index("files_created_idx").on(t.createdAt)],
);

// ─────────────────────────────────────────────────────────────────────────────
// BUSINESS TABLES — the Agent writes these. Example below shows the expected
// pattern: FK to users.id, timestamps, an index on the owner column. Replace
// with the app's real domain, then `pnpm db:generate` to emit a migration.
// ─────────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
// Reader preferences — one row per account, so a reader's settings follow them
// across devices. Signed-out visitors never touch this table; the reader keeps
// their settings in localStorage exactly as the original single-file page did.
//
// Font sizes are stored in HUNDREDTHS OF A REM (205 = 2.05rem) because that is
// exactly what the reader's own stepper manipulates. An integer of rem/100 is
// lossless, whereas a px integer would round 1.22rem to 20px and quietly drift
// the reader's typography on every login.
// ─────────────────────────────────────────────────────────────────────────────
export const userPreferences = pgTable(
  "user_preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // UNIQUE: one preferences row per account. `onConflictDoUpdate` on this
    // column is what makes the save idempotent under concurrent writes.
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    theme: text("theme").notNull().default("light"), // 'light' | 'dark'
    arabicSize: integer("arabic_size").notNull().default(205), // rem × 100
    urduSize: integer("urdu_size").notNull().default(122),
    pashtoSize: integer("pashto_size").notNull().default(116),
    pashtoVisible: boolean("pashto_visible").notNull().default(false),
    reciter: text("reciter").notNull().default("Alafasy_128kbps"),
    pauseSeconds: integer("pause_seconds").notNull().default(2),
    // Continue-reading position; null until the reader has scrolled anything.
    continueSurah: integer("continue_surah"), // 1–114
    continueVerse: integer("continue_verse"),
    readerData: jsonb("reader_data").$type<ReaderData>().notNull().default({
      bookmarks: [], lastBookmark: null, favorites: [], daily: { days: {} }, notes: {}, highlights: {},
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("user_preferences_user_idx").on(t.userId)],
);
