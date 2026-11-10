// Shared client/server constants.

// Session cookie name is per-app (derived from APP_SLUG) so two apps served on
// the same host cannot clobber each other's session cookie (DESIGN #13). The
// server owns the authoritative value via env; this helper keeps client/server
// in agreement.
export function sessionCookieName(slug: string): string {
  return `app_session_${slug}`;
}

export const USER_ROLES = ["user", "admin"] as const;

export type UserRole = (typeof USER_ROLES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// QURAN CORPUS FACTS
// These are the canonical counts, used by tests as the integrity oracle for the
// shipped corpus. They are NOT derived from it — a wrong corpus must fail.
// ─────────────────────────────────────────────────────────────────────────────
export const TOTAL_SURAHS = 114;
export const TOTAL_VERSES = 6236;

/** Canonical verse count per surah, index 0 = surah 1. */
export const VERSE_COUNTS: readonly number[] = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111,
  110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45,
  83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55,
  78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20,
  56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21,
  11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
] as const;

/**
 * Surah names (Arabic), index 0 = surah 1. Only the ones the UI leans on need
 * to be here; the reader itself renders the full name from the corpus. Kept
 * deliberately small: this is a labelled subset, not a second source of truth.
 */
export const SURAH_NAMES: readonly string[] = [
  "الفاتحة", "البقرة", "آل عمران", "النساء", "المائدة", "الأنعام", "الأعراف",
  "الأنفال", "التوبة", "يونس", "هود", "يوسف", "الرعد", "إبراهيم", "الحجر",
  "النحل", "الإسراء", "الكهف", "مريم", "طه", "الأنبياء", "الحج", "المؤمنون",
  "النور", "الفرقان", "الشعراء", "النمل", "القصص", "العنكبوت", "الروم",
  "لقمان", "السجدة", "الأحزاب", "سبأ", "فاطر", "يس", "الصافات", "ص", "الزمر",
  "غافر", "فصلت", "الشورى", "الزخرف", "الدخان", "الجاثية", "الأحقاف",
  "محمد", "الفتح", "الحجرات", "ق", "الذاريات", "الطور", "النجم", "القمر",
  "الرحمن", "الواقعة", "الحديد", "المجادلة", "الحشر", "الممتحنة", "الصف",
  "الجمعة", "المنافقون", "التغابن", "الطلاق", "التحريم", "الملك", "القلم",
  "الحاقة", "المعارج", "نوح", "الجن", "المزمل", "المدثر", "القيامة", "الإنسان",
  "المرسلات", "النبأ", "النازعات", "عبس", "التكوير", "الانفطار", "المطففين",
  "الانشقاق", "البروج", "الطارق", "الأعلى", "الغاشية", "الفجر", "البلد",
  "الشمس", "الليل", "الضحى", "الشرح", "التين", "العلق", "القدر", "البينة",
  "الزلزلة", "العاديات", "القارعة", "التكاثر", "العصر", "الهمزة", "الفيل",
  "قريش", "الماعون", "الكوثر", "الكافرون", "النصر", "المسد", "الإخلاص",
  "الفلق", "الناس",
] as const;

// ─────────────────────────────────────────────────────────────────────────────
// READER PREFERENCES
// The defaults below MUST match the ones the receiver of these values uses, or
// a first visit will visibly jump when a saved row arrives.
// ─────────────────────────────────────────────────────────────────────────────
export type Theme = "light" | "dark";

export const DEFAULT_PREFERENCES = {
  theme: "light" as Theme,
  arabicSize: 205, // rem × 100 = 2.05rem
  urduSize: 122, // 1.22rem
  pashtoSize: 116, // 1.16rem
  // Off by default, matching the reader's own `=== '1'` check.
  pashtoVisible: false,
  reciter: "Alafasy_128kbps",
  pauseSeconds: 2,
  continueSurah: null as number | null,
  continueVerse: null as number | null,
};

// The reader's own theme attribute is what styles it, so the DB value is
// narrowed here rather than trusted straight off the wire.
export interface Prefs {
  theme: Theme;
  arabicSize: number;
  urduSize: number;
  pashtoSize: number;
  pashtoVisible: boolean;
  reciter: string;
  pauseSeconds: number;
  continueSurah: number | null;
  continueVerse: number | null;
}

export type Preferences = Prefs;
