import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TOTAL_SURAHS, TOTAL_VERSES, VERSE_COUNTS } from "../shared/constants";

const base = join(process.cwd(), "client/public/quran");
const catalog = JSON.parse(readFileSync(join(base, "catalog.json"), "utf8")) as {
  surahs: Array<{ n:number; name:string; count:number }>;
  parahRanges:number[][];
};
const chunks = Array.from({length:30},(_,i)=>JSON.parse(readFileSync(join(base,`quran-parah-${i+1}.json`),"utf8")) as {
  parah:number; ayahs:Array<[number,number,string,string,string]>;
});
const all = chunks.flatMap(c=>c.ayahs);

describe("split Quran corpus integrity",()=>{
  it("ships metadata for all 114 surahs",()=>{
    expect(catalog.surahs).toHaveLength(TOTAL_SURAHS);
    expect(catalog.surahs.map(s=>s.n)).toEqual(Array.from({length:TOTAL_SURAHS},(_,i)=>i+1));
    expect(catalog.surahs.map(s=>s.count)).toEqual(VERSE_COUNTS);
  });
  it("ships exactly 30 individually numbered Parah files",()=>{
    expect(chunks.map(c=>c.parah)).toEqual(Array.from({length:30},(_,i)=>i+1));
    expect(chunks).toHaveLength(30);
  });
  it("contains every Quran verse exactly once with all translations",()=>{
    expect(all).toHaveLength(TOTAL_VERSES);
    const keys=all.map(([s,a])=>`${s}:${a}`);
    expect(new Set(keys).size).toBe(TOTAL_VERSES);
    expect(all.every(([, ,ar,ur,ps])=>!!ar.trim()&&!!ur.trim()&&!!ps.trim())).toBe(true);
    const counts=Array(TOTAL_SURAHS).fill(0);
    all.forEach(([s])=>counts[s-1]++);
    expect(counts).toEqual(VERSE_COUNTS);
  });
  it("starts with Al-Fatihah and ends with An-Nas",()=>{
    expect(all[0][0]).toBe(1); expect(all[0][1]).toBe(1);
    expect(all.at(-1)?.slice(0,2)).toEqual([114,6]);
  });
});
