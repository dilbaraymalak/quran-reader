import type { UserRole } from "./constants";

// The identity contract every AuthProvider yields (DESIGN §5.1). Business code
// depends ONLY on this shape — never on HOW the user authenticated — which is
// what makes auth pluggable (local today, SSO later) with zero business-code
// churn. NOTE: no password_hash / provider-internal fields here on purpose.
export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
}

/** Account-synced reader data stored per user. */
export interface ReaderData {
  bookmarks: Array<{ surah: number; ayah: number }>;
  lastBookmark: { surah: number; ayah: number } | null;
  favorites: Array<{ surah: number }>;
  daily: { days: Record<string, string[]> };
  notes: Record<string, string>;
  highlights: Record<string, boolean>;
}

export const EMPTY_READER_DATA: ReaderData = {
  bookmarks: [],
  lastBookmark: null,
  favorites: [],
  daily: { days: {} },
  notes: {},
  highlights: {},
};
