import { describe, expect, it } from "vitest";
import { translateUiText } from "./ui-translations";

const screenLabels = [
  "Reader menu", "Dashboard", "Settings", "Saved Ayat", "Favorite Surahs", "Ayah Notes", "Help & guide", "About & contact", "Sources",
  "Appearance", "Translation", "Audio / Voice", "Reading", "General", "Daily goal", "Offline mode",
  "Find a place", "Read and save", "Listen and learn", "How do I open an Ayah directly?", "How do I continue reading?",
  "Arabic Quran text", "Urdu translation", "Pashto translation", "English translation", "Arabic recitation", "Urdu recitation", "Pashto recitation",
  "Download for Offline", "Delete Downloaded", "Forgot password?", "Get reset code", "Set new password",
];

describe("global UI translation catalogue", () => {
  it("switches every screen catalogue label through Urdu, Pashto, then English", () => {
    for (const label of screenLabels) {
      const urdu = translateUiText(label, "اردو");
      const pashto = translateUiText(label, "پښتو");
      // The live DOM translator retains each node's original text, so the
      // English pass starts from that canonical label rather than translating
      // an ambiguous Urdu/Pashto word back by guesswork.
      const english = translateUiText(label, "English");
      expect(urdu, `Urdu: ${label}`).not.toBe(label);
      expect(pashto, `Pashto: ${label}`).not.toBe(label);
      expect(english, `English after language cycle: ${label}`).toBe(label);
    }
  });
});
