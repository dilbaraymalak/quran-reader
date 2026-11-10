import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TOTAL_SURAHS, TOTAL_VERSES, VERSE_COUNTS } from "../shared/constants";

// Integrates the ACTUAL shipped corpus against the canonical counts. The whole
// reader is built on this one asset: if it is truncated, misordered, or missing
// a translation, every surah in the UI lies about what it contains. Checks the
// file on disk rather than a fixture, so a bad build fails here.
//
// Layout (as the reader consumes it):
//   corpus.surahs[i] = [number, arabicName, latinName, urduName, verseCount,
//                       revelationType, ?, verses[]]
//   verses[v]        = [arabic, urdu]
//   corpus.pashto    = { "<surahNumber>": ["pashto", ...] }
type Verse = [arabic: string, urdu: string];

const corpus = JSON.parse(
  readFileSync(join(process.cwd(), "client/public/quran/corpus.json"), "utf8"),
) as {
  surahs: [
    number,
    string,
    string,
    string,
    number,
    string,
    number,
    Verse[],
  ][];
  pashto: Record<string, string[]>;
};

const allVerses: Verse[] = corpus.surahs.flatMap((s) => s[7]);

describe("Quran corpus integrity", () => {
  it("has all 114 surahs", () => {
    expect(corpus.surahs).toHaveLength(TOTAL_SURAHS);
  });

  it("numbers the surahs 1..114 in order", () => {
    const numbers = corpus.surahs.map((s) => s[0]);
    expect(numbers).toEqual(Array.from({ length: TOTAL_SURAHS }, (_, i) => i + 1));
  });

  it("matches the canonical verse count for every surah", () => {
    // One pair of assertions per surah, so a mismatch names the surah.
    corpus.surahs.forEach((s, i) => {
      expect(s[4], `surah ${s[0]} declared verse count`).toBe(VERSE_COUNTS[i]);
      expect(s[7], `surah ${s[0]} actual verse rows`).toHaveLength(VERSE_COUNTS[i]);
    });
  });

  it("totals 6,236 verses", () => {
    expect(allVerses).toHaveLength(TOTAL_VERSES);
  });

  it("has no empty Arabic or Urdu text in any verse", () => {
    const empty: string[] = [];
    corpus.surahs.forEach((s) => {
      s[7].forEach((v, vi) => {
        if (!v[0]?.trim()) empty.push(`${s[0]}:${vi + 1} arabic`);
        if (!v[1]?.trim()) empty.push(`${s[0]}:${vi + 1} urdu`);
      });
    });
    expect(empty).toEqual([]);
  });

  it("has a Pashto translation for every surah, in verse-count step", () => {
    const problems: string[] = [];
    corpus.surahs.forEach((s, i) => {
      const ps = corpus.pashto[String(s[0])];
      if (!Array.isArray(ps)) {
        problems.push(`surah ${s[0]}: missing`);
        return;
      }
      if (ps.length !== VERSE_COUNTS[i]) {
        problems.push(`surah ${s[0]}: ${ps.length} verses, expected ${VERSE_COUNTS[i]}`);
      }
      ps.forEach((t, vi) => {
        if (!t?.trim()) problems.push(`surah ${s[0]}:${vi + 1} pashto empty`);
      });
    });
    expect(problems).toEqual([]);
  });

  it("keeps Arabic in Arabic script and Urdu distinct from it", () => {
    // Guards the column order: an Arabic verse is overwhelmingly Arabic-script
    // code points, and the Urdu column must not simply repeat it (which is what
    // a mis-shifted column would produce).
    const arabicScript = /^[\u0600-\u06FF\u0750-\u077F\s\u064B-\u0652\u06D6-\u06ED]+$/;
    const [arabic, urdu] = corpus.surahs[0][7][0];
    expect(arabicScript.test(arabic)).toBe(true);
    expect(urdu).not.toBe(arabic);
    expect(corpus.pashto["1"][0]).not.toBe(arabic);
  });

  it("preserves the well-known first and last surahs", () => {
    // Al-Fatihah 1:1 and An-Nas 114 — a cheap end-to-end canary that the file
    // starts and ends where it should.
    expect(corpus.surahs[0][7][0][0]).toContain("بِسْمِ");
    expect(corpus.surahs[113][0]).toBe(114);
    expect(corpus.surahs[113][7]).toHaveLength(6);
  });
});
