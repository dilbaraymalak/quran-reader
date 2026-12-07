import { applyUiLanguage, type UiLanguage } from "./ui-translations";
import { clearOfflineAudio, downloadAudioRange, listOfflineAudio } from "../lib/offline-audio";

type SurahItem = { n: number; name: string; meaning: string; urdu: string; count: number };
type JuzItem = [number, string, string, number, number, number, number];
type FeaturePrefs = {
  theme: "light" | "dark"; fontSize: "small" | "medium" | "large" | "xl";
  arabicFont: "uthmani" | "amiri" | "naskh"; showUrdu: boolean; showPashto: boolean;
  showTransliteration: boolean; showEnglish: boolean; translations: string[]; reciter: string; speed: number;
  autoNext: boolean; repeat: "1" | "3" | "infinite"; sleepMinutes: number;
  continueReading: boolean; autoBookmark: boolean; oneSabaq: boolean;
  dailyGoal: number; autoDownload: boolean; appLanguage: string;
};

const PREF_KEY = "quran-pro-prefs";
const DEFAULT_PREFS: FeaturePrefs = {
  theme: "light", fontSize: "medium", arabicFont: "uthmani", showUrdu: true,
  showPashto: true, showTransliteration: false, showEnglish: false, translations: ["urdu", "pashto"],
  reciter: "Alafasy_128kbps", speed: 1, autoNext: false, repeat: "1", sleepMinutes: 0,
  continueReading: true, autoBookmark: true, oneSabaq: false, dailyGoal: 10,
  autoDownload: false, appLanguage: "اردو",
};

type FeatureApi = {
  surahs: SurahItem[];
  juz: JuzItem[];
  navigate: (surah: number, ayah?: number) => void;
  playRange: (language: "ar" | "ur" | "ps", startSurah: number, startAyah: number, endSurah: number, endAyah: number) => void;
  miniAction: (action: string, value?: string | number) => void;
  settingChanged: (key: keyof FeaturePrefs, value: FeaturePrefs[keyof FeaturePrefs]) => void;
  currentPosition: () => { surah: number; ayah: number };
  currentAudio: () => string;
};

const ICONS: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  settings: '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1 0 2Z"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 5.5V22M8 7h8M8 11h7"/>',
  chart: '<path d="M4 20V10m8 10V4m8 16v-7"/><path d="M2 20h20"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.2 1.8c-1 .9-1.8 1.2-1.8 2.7M12 17h.01"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>',
  star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9z"/>',
  bookmark: '<path d="M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18l-6-4-6 4z"/>',
  close: '<path d="m18 6-12 12M6 6l12 12"/>',
  dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
};
const icon = (name: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.book}</svg>`;
const readPrefs = (): FeaturePrefs => {
  try { return { ...DEFAULT_PREFS, theme: (document.documentElement.getAttribute("data-theme") as FeaturePrefs["theme"]) || DEFAULT_PREFS.theme, ...JSON.parse(localStorage.getItem(PREF_KEY) || "{}") }; }
  catch { return { ...DEFAULT_PREFS }; }
};
const safe = (value: string) => value.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));

export function mountProFeatures(api: FeatureApi): void {
  const root = document.querySelector<HTMLElement>("#quran-reader-root");
  if (!root) return;
  let prefs = readPrefs();
  let screen = "";
  let searchRows: Array<{ title: string; detail: string; surah: number; ayah: number }> = [];
  let searchTimer: ReturnType<typeof setTimeout>;
  let returnFocus: HTMLElement | null = null;
  const saved = (key: string, fallback: any = []) => {
    try { return JSON.parse(localStorage.getItem(key) || "null") || fallback; } catch { return fallback; }
  };
  const setPref = <K extends keyof FeaturePrefs>(key: K, value: FeaturePrefs[K]) => {
    prefs = { ...prefs, [key]: value };
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch {}
    api.settingChanged(key, value);
    if (key === "appLanguage") applyLanguage(String(value));
    if (screen === "settings") renderScreen();
    updateMini();
  };
  function applyLanguage(language: string) {
    const code = language === "اردو" ? "ur" : language === "پښتو" ? "ps" : "en";
    document.documentElement.lang = code;
    document.documentElement.dir = code === "en" ? "ltr" : "rtl";
    if (screen) renderScreen();
    applyUiLanguage(root, language as UiLanguage);
  }
  function translateRenderedScreen(language: string) {
    applyUiLanguage(root, language as UiLanguage);
  }
  const rootUi = document.createElement("div");
  rootUi.id = "proFeaturesRoot";
  rootUi.innerHTML = `
    <div class="pro-overlay" id="proOverlay" aria-hidden="true"><section class="pro-sheet" role="dialog" aria-modal="true" aria-labelledby="proTitle">
      <header class="pro-sheet-head"><div><small>QURAN READER · PRO</small><h2 id="proTitle">Pro</h2></div><button class="pro-icon-btn" data-close aria-label="Close">${icon("close")}</button></header>
      <div class="pro-sheet-content" id="proContent"></div>
    </section></div>
    <div class="pro-overlay pro-search-overlay" id="proSearchOverlay" aria-hidden="true"><section class="pro-sheet pro-search-sheet" role="dialog" aria-modal="true" aria-label="Quran search">
      <header class="pro-sheet-head"><div><small>QUICK NAVIGATION</small><h2>Find a Surah, Parah, or Ayah</h2></div><button class="pro-icon-btn" data-close-search aria-label="Close search">${icon("close")}</button></header>
      <div class="pro-search-box"><span>${icon("search")}</span><input id="proSearchInput" type="search" autocomplete="off" placeholder="Yaseen, Surah 36, Parah 2, 2:255"><button id="proVoiceSearch" class="pro-icon-btn" aria-label="Voice search">${icon("mic")}</button></div>
      <div id="proSearchResults" class="pro-search-results"></div>
    </section></div>
    <aside class="pro-mini-player" id="proMiniPlayer" aria-label="Audio player">
      <div class="pro-mini-title"><span class="pro-live-dot"></span><span id="proMiniStatus">Ready to listen</span><small id="proMiniPosition">1:1</small></div>
      <div class="pro-mini-progress" aria-label="Audio progress"><i id="proMiniProgress"></i></div>
      <div class="pro-mini-controls"><button data-mini="previous" aria-label="Previous ayah">‹</button><button class="pro-mini-play" data-mini="toggle" aria-label="Play or pause">▶</button><button data-mini="next" aria-label="Next ayah">›</button></div>
      <div class="pro-mini-options"><label>Speed<select id="proMiniSpeed"><option>0.5</option><option>0.75</option><option>1</option><option>1.25</option><option>1.5</option><option>2</option></select>×</label><label>Repeat<select id="proMiniRepeat"><option value="1">1×</option><option value="3">3×</option><option value="infinite">∞</option></select></label><button id="proMiniTimer">Timer</button></div>
    </aside>
    <div class="pro-toast" id="proToast" role="status"></div>`;
  root.appendChild(rootUi);

  const overlay = rootUi.querySelector<HTMLElement>("#proOverlay")!;
  const content = rootUi.querySelector<HTMLElement>("#proContent")!;
  const searchOverlay = rootUi.querySelector<HTMLElement>("#proSearchOverlay")!;
  const searchInput = rootUi.querySelector<HTMLInputElement>("#proSearchInput")!;
  const searchResults = rootUi.querySelector<HTMLElement>("#proSearchResults")!;
  const showToast = (text: string) => {
    const node = rootUi.querySelector<HTMLElement>("#proToast")!;
    node.textContent = text; node.classList.add("on");
    window.setTimeout(() => node.classList.remove("on"), 2300);
  };
  const openScreen = (name: string) => {
    if (!overlay.classList.contains("on")) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    screen = name; renderScreen(); overlay.classList.add("on"); overlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("pro-lock-scroll");
    window.requestAnimationFrame(() => rootUi.querySelector<HTMLElement>("#proOverlay [data-close]")?.focus());
  };
  const closeScreen = () => {
    overlay.classList.remove("on"); overlay.setAttribute("aria-hidden", "true");
    if (!searchOverlay.classList.contains("on")) document.body.classList.remove("pro-lock-scroll");
    if (returnFocus?.isConnected) returnFocus.focus(); returnFocus = null;
  };
  const openSearch = () => {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    searchOverlay.classList.add("on"); searchOverlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("pro-lock-scroll"); searchInput.value = ""; updateSearch("");
    window.setTimeout(() => searchInput.focus(), 30);
  };
  const closeSearch = () => {
    searchOverlay.classList.remove("on"); searchOverlay.setAttribute("aria-hidden", "true");
    if (!overlay.classList.contains("on")) document.body.classList.remove("pro-lock-scroll");
    if (returnFocus?.isConnected) returnFocus.focus(); returnFocus = null;
  };

  rootUi.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (searchOverlay.classList.contains("on")) closeSearch();
      else if (overlay.classList.contains("on")) closeScreen();
      else return;
      event.preventDefault(); event.stopPropagation(); return;
    }
    if (event.key !== "Tab") return;
    const dialog = searchOverlay.classList.contains("on") ? searchOverlay : overlay.classList.contains("on") ? overlay : null;
    const focusable = dialog ? [...dialog.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])")] : [];
    if (!focusable.length) { event.preventDefault(); return; }
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });

  function parseSearch(query: string) {
    const q = query.trim();
    if (!q) return [] as typeof searchRows;
    const parah = q.match(/^(?:parah|para|juz|پارہ|پارو)\s*[:#-]?\s*(\d+)$/i);
    if (parah) {
      const j = api.juz.find(item => item[0] === Number(parah[1]));
      return j ? [{ title: `Parah ${j[0]} · ${j[2]}`, detail: `Start at ${j[3]}:${j[4]}`, surah: j[3], ayah: j[4] }] : [];
    }
    const ayah = q.match(/^(\d{1,3})\s*[:：.]\s*(\d{1,3})$/);
    if (ayah) {
      const s = api.surahs.find(item => item.n === Number(ayah[1]));
      if (!s || Number(ayah[2]) < 1 || Number(ayah[2]) > s.count) return [];
      return [{ title: `${s.meaning} · Ayah ${ayah[2]}`, detail: `${s.n}:${ayah[2]}`, surah: s.n, ayah: Number(ayah[2]) }];
    }
    const surahQuery = q.replace(/^(?:surah|sura|سورۃ|سورت)\s*/i, "").trim();
    if (/^\d{1,3}$/.test(surahQuery)) {
      const n = Number(surahQuery), s = api.surahs.find(item => item.n === n);
      return s ? [{ title: `Surah ${s.n} · ${s.meaning}`, detail: `${s.urdu} · ${s.count} ayat`, surah: s.n, ayah: 1 }] : [];
    }
    const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const normalizedQuery = normalize(surahQuery);
    const aliases: Record<number, string> = { 1:"fatiha alhamd", 18:"kahf", 36:"yaseen ya seen yasin", 55:"rahman", 56:"waqiah waqia", 67:"mulk", 112:"ikhlas", 113:"falaq", 114:"naas" };
    return api.surahs.filter(s => normalize(`${s.meaning} ${s.urdu} ${s.name} ${aliases[s.n] || ""}`).includes(normalizedQuery))
      .slice(0, 12).map(s => ({ title: `Surah ${s.n} · ${s.meaning}`, detail: `${s.urdu} · ${s.count} ayat`, surah: s.n, ayah: 1 }));
  }
  function updateSearch(query: string) {
    searchRows = parseSearch(query);
    if (!query.trim()) {
      searchResults.innerHTML = `<p class="pro-empty-hint">Examples: <b>Yaseen</b>, <b>Parah 2</b>, <b>2:255</b></p>`;
      return;
    }
    searchResults.innerHTML = searchRows.length ? searchRows.map((row, index) => `<button class="pro-result" data-search-index="${index}"><span>${icon("book")}</span><i><b>${safe(row.title)}</b><small>${safe(row.detail)}</small></i><em>Open →</em></button>`).join("") : `<p class="pro-empty-hint">No matching Surah, Parah, or Ayah.</p>`;
  }

  const navItem = (id: string, title: string, sub: string, glyph: string) => `<button class="pro-menu-item" data-screen="${id}"><span class="pro-menu-glyph">${icon(glyph)}</span><i><b>${title}</b><small>${sub}</small></i><em>›</em></button>`;
  function renderScreen() {
    const titles: Record<string, string> = { menu: "Reader menu", settings: "Settings", dashboard: "Reading dashboard", help: "Help & guide", faq: "Frequently asked questions", about: "About Quran Reader", sources: "Sources and licenses", bookmarks: "Saved Ayat", favorites: "Favorite Surahs", notes: "Ayah Notes", tutorial: "How to use" };
    rootUi.querySelector("#proTitle")!.textContent = titles[screen] || "Quran Reader";
    if (screen === "menu") {
      content.innerHTML = `<div class="pro-menu-grid"><button data-command="voiceSearch">${icon("mic")}<b>Voice search</b><small>Find by speaking</small></button><button data-command="playParah">${icon("book")}<b>Play current Parah</b><small>Arabic, Urdu, or Pashto</small></button></div>${navItem("dashboard", "Dashboard", "Progress, daily goal, and streak", "chart")}${navItem("settings", "Settings", "Appearance, audio, and reading", "settings")}${navItem("bookmarks", "Saved Ayat", "Your reading bookmarks", "bookmark")}${navItem("notes", "Ayah Notes", "Personal notes and highlights", "book")}${navItem("favorites", "Favorite Surahs", "Quick access to Surahs", "star")}${navItem("help", "Help & guide", "Tutorial and common questions", "help")}${navItem("about", "About & contact", "Feedback and sharing", "book")}${navItem("sources", "Sources", "Text, translation, and audio attribution", "book")}`;
    } else if (screen === "settings") renderSettings();
    else if (screen === "dashboard") renderDashboard();
    else if (screen === "help") renderHelp();
    else if (screen === "faq") renderFaq();
    else if (screen === "about") renderAbout();
    else if (screen === "sources") renderSources();
    else if (screen === "bookmarks") renderSaved("bookmarks");
    else if (screen === "notes") renderNotes();
    else if (screen === "favorites") renderSaved("favorites");
    else if (screen === "tutorial") renderTutorial(0);
    if (prefs.appLanguage && prefs.appLanguage !== "English") translateRenderedScreen(prefs.appLanguage);
  }

  function renderSettings() {
    const choose = (key: keyof FeaturePrefs, value: FeaturePrefs[keyof FeaturePrefs], label: string) => `<button class="pro-choice ${prefs[key] === value ? "selected" : ""}" data-pref="${key}" data-value="${String(value)}">${label}</button>`;
    const toggle = (key: keyof FeaturePrefs, label: string, detail = "") => `<label class="pro-toggle-row"><span><b>${label}</b>${detail ? `<small>${detail}</small>` : ""}</span><input type="checkbox" data-toggle="${key}" ${prefs[key] ? "checked" : ""}><i></i></label>`;
    content.innerHTML = `
      <section class="pro-setting-section"><h3><span>✦</span> Appearance</h3><div class="pro-setting-card"><b>Theme</b><div class="pro-choices">${choose("theme", "light", "Light")}${choose("theme", "dark", "Dark")}</div><b>Font size</b><div class="pro-choices">${choose("fontSize", "small", "Small")}${choose("fontSize", "medium", "Medium")}${choose("fontSize", "large", "Large")}${choose("fontSize", "xl", "Extra large")}</div><b>Arabic style</b><div class="pro-choices">${choose("arabicFont", "uthmani", "Uthmani")}${choose("arabicFont", "amiri", "Amiri")}${choose("arabicFont", "naskh", "Naskh")}</div>${toggle("showTransliteration", "Transliteration", "Latin rendering of Arabic text")}</div></section>
      <section class="pro-setting-section"><h3><span>✦</span> Translation</h3><div class="pro-setting-card">${toggle("showUrdu", "Urdu · Shamshad Ali Khan")}${toggle("showPashto", "Pashto")}${toggle("showEnglish", "English", "Pickthall English text is stored locally.")}</div></section>
      <section class="pro-setting-section"><h3><span>✦</span> Audio / Voice</h3><div class="pro-setting-card"><b>Qari</b><select data-select="reciter"><option value="Alafasy_128kbps">Mishary Rashid Alafasy</option><option value="Abdul_Basit_Murattal_192kbps">Abdul Basit</option><option value="Husary_128kbps">Mahmoud Khalil Al-Husary</option><option value="Minshawy_Murattal_128kbps">El-Minshawi</option><option value="Abu_Bakr_Ash-Shaatree_128kbps">Abu Bakr Ash-Shaatree</option><option value="MaherAlMuaiqly128kbps">Maher Al Muaiqly</option></select><b>Playback speed</b><div class="pro-choices">${[0.5, 1, 1.25, 1.5, 2].map(value => choose("speed", value, `${value}×`)).join("")}</div>${toggle("autoNext", "Auto-play next Ayah") }<b>Repeat Ayah</b><div class="pro-choices">${choose("repeat", "1", "1×")}${choose("repeat", "3", "3×")}${choose("repeat", "infinite", "∞ Hifz")}</div><b>Sleep timer</b><div class="pro-choices">${[0, 5, 10, 15, 30].map(value => choose("sleepMinutes", value, value ? `${value} min` : "Off")).join("")}</div></div></section>
      <section class="pro-setting-section"><h3><span>✦</span> Reading</h3><div class="pro-setting-card">${toggle("continueReading", "Continue where I left off")}${toggle("autoBookmark", "Auto-save last read Ayah")}${toggle("oneSabaq", "One Sabaq at a time") }<b>Daily goal</b><div class="pro-choices">${[5, 10, 20, 50].map(value => choose("dailyGoal", value, `${value} Ayat`)).join("")}<button class="pro-choice ${prefs.dailyGoal === 1000 ? "selected" : ""}" data-goal="parah">1 Parah</button></div></div></section>
      <section class="pro-setting-section"><h3><span>✦</span> General</h3><div class="pro-setting-card">${toggle("autoDownload", "Offline mode", "Save text and translations locally. Download audio per Surah or Parah.") }<div class="pro-offline-manager"><b>Downloaded audio</b><span id="offlineAudioStats">Loading…</span><progress id="offlineAudioProgress" max="1" value="0" hidden></progress><button class="pro-wide-action" data-command="deleteOfflineAudio">Delete Downloaded</button></div><button class="pro-wide-action" data-command="clearCache">Clear offline text cache</button><b>App language</b><div class="pro-choices">${["اردو", "پښتو", "English"].map(value => choose("appLanguage", value, value)).join("")}</div></div></section>`;
    const reciterSelect = content.querySelector<HTMLSelectElement>('[data-select="reciter"]');
    if (reciterSelect) reciterSelect.value = prefs.reciter;
    void refreshOfflineStats();
  }

  const formatBytes = (bytes: number) => bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  async function refreshOfflineStats() {
    const node = content.querySelector<HTMLElement>("#offlineAudioStats");
    if (!node) return;
    try { const rows = await listOfflineAudio(); node.textContent = `${rows.length} files · ${formatBytes(rows.reduce((sum, row) => sum + row.bytes, 0))}`; }
    catch { node.textContent = "Audio storage unavailable in this browser."; }
  }
  async function startAudioDownload(refs: Array<{surah:number;ayah:number}>, control: HTMLButtonElement) {
    const previous = control.textContent;
    const reciter = localStorage.getItem("quran-reciter") || "Alafasy_128kbps";
    control.disabled = true;
    const progress = rootUi.querySelector<HTMLProgressElement>("#offlineAudioProgress");
    if (progress) { progress.hidden = false; progress.max = refs.length; progress.value = 0; }
    try {
      await downloadAudioRange(refs, reciter, state => {
        control.textContent = `Downloading ${state.completed}/${state.total}`;
        if (progress) progress.value = state.completed;
        const node = rootUi.querySelector<HTMLElement>("#offlineAudioStats");
        if (node) node.textContent = `Downloading ${state.completed}/${state.total} · ${formatBytes(state.bytes)}`;
      });
      control.textContent = "Downloaded ✓"; showToast(`Saved ${refs.length} audio files for offline playback.`); void refreshOfflineStats();
    } catch (error) {
      control.textContent = "Retry Download"; showToast(error instanceof Error ? error.message : "Audio download failed."); void refreshOfflineStats();
    } finally {
      control.disabled = false; if (progress) progress.hidden = true;
      window.setTimeout(() => { if (control.isConnected) control.textContent = previous || "Download for Offline"; }, 5000);
    }
  }

  function renderDashboard() {
    const data = getProgress();
    const position = api.currentPosition();
    const allVerses = api.surahs.reduce((sum, s) => sum + s.count, 0);
    const progress = Math.round((ordinal(position.surah, position.ayah) / allVerses) * 100);
    const goal = prefs.dailyGoal;
    const activeParah = api.juz.find(row => row[3] === position.surah && row[4] <= position.ayah && (row[5] > position.surah || (row[5] === position.surah && row[6] >= position.ayah))) || api.juz[0];
    const parahGoal = activeParah ? ordinal(activeParah[5], activeParah[6]) - ordinal(activeParah[3], activeParah[4]) + 1 : 200;
    const target = goal === 1000 ? parahGoal : goal;
    const goalLabel = goal === 1000 ? "1 Parah" : `${goal} Ayat`;
    content.innerHTML = `<div class="pro-progress-card"><small>QURAN COMPLETION</small><b>${progress}%</b><div class="pro-progress-track"><i style="width:${progress}%"></i></div><span>${position.surah}:${position.ayah} · ${allVerses} total Ayat</span></div><div class="pro-dashboard-grid"><article><span>Ayat completed today</span><b>${data.today.length} / ${goalLabel}</b><small>${data.today.length >= target ? "Daily goal complete" : `${Math.max(0, target - data.today.length)} Ayat to goal`}</small></article><article><span>Reading streak</span><b>${data.streak} days</b><small>Keep your daily rhythm</small></article></div><button class="pro-primary-action" data-command="continue">Continue reading · ${position.surah}:${position.ayah}</button>`;
  }

  function renderHelp() {
    const illustrations = [
      '<svg viewBox="0 0 80 56" role="img" aria-label="Search field and result"><rect x="8" y="9" width="64" height="14" rx="7"/><circle cx="18" cy="16" r="4"/><path d="m21 19 4 4M17 16h2M18 34h45M18 42h33"/></svg>',
      '<svg viewBox="0 0 80 56" role="img" aria-label="Open Quran with saved bookmark"><path d="M9 13c12-4 22-1 31 5v29c-9-6-19-9-31-5zM71 13c-12-4-22-1-31 5v29c9-6 19-9 31-5z"/><path d="M59 8h8v17l-4-3-4 3zM18 24h13M18 31h13M49 24h12M49 31h12"/></svg>',
      '<svg viewBox="0 0 80 56" role="img" aria-label="Audio player controls"><circle cx="40" cy="27" r="20"/><path d="m36 18 13 9-13 9zM12 48h56M15 44v8M65 44v8"/></svg>',
    ];
    content.innerHTML = `<div class="pro-guide-cards"><article>${illustrations[0]}<span>01</span><b>Find a place</b><p>Search by Surah name or number, Parah number, or Ayah such as 2:255. Tap a result to jump there instantly.</p></article><article>${illustrations[1]}<span>02</span><b>Read and save</b><p>Use the bookmark on any Ayah. Star a Surah to keep it in Favorites. Your reading position is saved on this device.</p></article><article>${illustrations[2]}<span>03</span><b>Listen and learn</b><p>Use the audio buttons for Arabic, Urdu, or Pashto. The mini-player keeps playback controls available as you read.</p></article></div><button class="pro-wide-action" data-screen="faq">Browse 10 common questions</button><button class="pro-primary-action" data-command="tutorial">Replay the 3-step tutorial</button>`;
  }

  function renderFaq() {
    const questions = [
      ["How do I open an Ayah directly?", "Open Search and enter a reference such as 2:255, or search a Surah name or Parah number."],
      ["How do I continue reading?", "Your last position is saved on this device. Use Continue reading from the menu or dashboard."],
      ["How do I bookmark an Ayah?", "Tap the bookmark icon in the Ayah controls. Open Saved Ayat from the menu to return to it."],
      ["How do I favorite a Surah?", "Tap the star beside a Surah title. Favorites are stored locally on this device."],
      ["Can audio play a whole Surah?", "Yes. Use the Surah audio buttons or the mini-player."],
      ["Can audio play a whole Parah?", "Open the three-dot menu and choose Play current Parah, then select Arabic, Urdu, or Pashto."],
      ["How do I change playback speed?", "Use Speed in the mini-player or the Audio / Voice section of Settings."],
      ["Does the app work offline?", "The Quran corpus is saved by the service worker after the first successful visit. Enable Auto-download in Settings."],
      ["Is English translation included?", "Pickthall English translation is available as a local file and loads only when enabled."],
      ["How do I clear cached Quran data?", "Open Settings → General → Clear offline cache. This does not remove your saved settings or bookmarks."],
    ];
    content.innerHTML = questions.map(([q, a]) => `<details class="pro-faq"><summary>${q}</summary><p>${a}</p></details>`).join("");
  }

  function renderAbout() {
    content.innerHTML = `<div class="pro-about-mark">قرآنِ کریم</div><p class="pro-about-copy">A local-first Quran reader with Arabic text, Urdu and Pashto translation, audio, bookmarks, and reading progress.</p><button class="pro-wide-action" data-screen="sources">Sources and licenses</button><button class="pro-wide-action" data-command="feedback">Contact / Send feedback</button><button class="pro-wide-action" data-command="share">Share app</button>`;
  }

  function renderSources() {
    const rows = [["Arabic Quran text","Bundled corpus · edition not identified","License not recorded"],["Urdu translation","Bundled corpus · translator / edition not identified","License not recorded"],["Pashto translation","Zakaria Abulsalam (also noted as Abdul Wali) · bundled corpus","License not recorded"],["English translation","Pickthall · local JSON edition","License not recorded"],["Arabic recitation","EveryAyah / Islamic Network · selectable Qaris","Audio license not recorded"],["Urdu recitation","Shamshad Ali Khan · EveryAyah","Audio license not recorded"],["Pashto recitation","Shafeeq ur Rahman · Archive.org mirror","Audio license not recorded"]];
    content.innerHTML = `<p class="pro-empty-hint">Available source metadata. License terms are marked when they are not recorded in the bundled metadata.</p>${rows.map(([title, edition, license]) => `<article class="pro-source-details"><b>${title}</b><p><strong>Source / edition:</strong> ${edition}</p><p><strong>License:</strong> ${license}</p></article>`).join("")}`;
  }

  function renderSaved(kind: "bookmarks" | "favorites") {
    const key = kind === "bookmarks" ? "quran-bookmarks" : "quran-favorites";
    const items: Array<{ surah: number; ayah?: number }> = saved(key, []);
    if (kind === "bookmarks") {
      const last = saved("quran-last-bookmark", null as any);
      if (last && !items.some(item => item.surah === last.surah && item.ayah === last.ayah)) items.unshift(last);
    }
    const rows = items.map(item => {
      const surah = api.surahs.find(s => s.n === item.surah);
      if (!surah) return "";
      return `<button class="pro-saved-row" data-open-saved="${item.surah}:${item.ayah || 1}"><span>${icon(kind === "bookmarks" ? "bookmark" : "star")}</span><b>${safe(surah.meaning)}${item.ayah ? ` · Ayah ${item.ayah}` : ""}</b><small>${surah.n}:${item.ayah || 1}</small><em data-remove-saved="${item.surah}:${item.ayah || ""}">×</em></button>`;
    }).join("");
    content.innerHTML = rows || `<p class="pro-empty-hint">Nothing saved yet. ${kind === "bookmarks" ? "Tap the bookmark beside an Ayah." : "Star a Surah to add it here."}</p>`;
  }

  function renderNotes() {
    const notes = saved("quran-ayah-notes", {} as Record<string, string>);
    const highlights = saved("quran-ayah-highlights", {} as Record<string, boolean>);
    const keys = [...new Set([...Object.keys(notes), ...Object.keys(highlights)])].filter(key => {
      const match = key.match(/^([1-9]\d?):([1-9]\d{0,2})$/);
      if (!match) return false;
      const surah = api.surahs.find(item => item.n === Number(match[1]));
      return !!surah && Number(match[2]) <= surah.count;
    }).sort((a, b) => {
      const [as, aa] = a.split(":").map(Number); const [bs, ba] = b.split(":").map(Number);
      return as - bs || aa - ba;
    });
    const rows = keys.map(key => {
      const [surahN, ayahN] = key.split(":").map(Number);
      const surah = api.surahs.find(item => item.n === surahN);
      if (!surah) return "";
      const label = `${safe(surah.meaning)} · Ayah ${ayahN}`;
      const noteText = typeof notes[key] === "string" ? notes[key] : "";
      return `<div class="pro-note-row"><button class="pro-saved-row" data-open-saved="${key}"><span>${icon(noteText ? "book" : "star")}</span><b>${label}</b><small>${key}</small><em>›</em></button>${noteText ? `<p>${safe(noteText)}</p>` : ""}<button class="pro-note-edit" data-edit-note="${key}">Edit note</button><button class="pro-note-edit" data-remove-note="${key}">Remove note / highlight</button></div>`;
    }).join("");
    content.innerHTML = rows || `<p class="pro-empty-hint">No notes or highlights yet. Use ✎ or ▰ beside any Ayah while reading.</p>`;
  }

  function ordinal(surah: number, ayah: number) {
    return api.surahs.slice(0, Math.max(0, surah - 1)).reduce((sum, s) => sum + s.count, 0) + Math.max(1, ayah);
  }
  function getProgress() {
    const value = saved("quran-pro-daily", { days: {} as Record<string, string[]> });
    const today = pakistanDateKey(new Date());
    const days = value.days || {};
    const todayItems: string[] = days[today] || [];
    let streak = 0;
    const todayParts = today.split("-").map(Number);
    const d = new Date(Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2], 12));
    while (true) {
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}`;
      if (!days[key]?.length) break;
      streak++; d.setUTCDate(d.getUTCDate() - 1);
    }
    return { today: todayItems, streak, days };
  }
  function markAyahDone(surah: number, ayah: number) {
    const p = getProgress(); const today = pakistanDateKey(new Date()); const key = `${surah}:${ayah}`;
    const list = p.days[today] || [];
    if (!list.includes(key)) list.push(key);
    p.days[today] = list;
    try { localStorage.setItem("quran-pro-daily", JSON.stringify({ days: p.days })); } catch {}
  }
  function pakistanDateKey(date: Date) {
    const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
    const part = (type: string) => parts.find(p=>p.type===type)?.value || "00";
    return `${part("year")}-${part("month")}-${part("day")}`;
  }

  function updateMini() {
    const position = api.currentPosition();
    rootUi.querySelector<HTMLElement>("#proMiniPosition")!.textContent = `${position.surah}:${position.ayah}`;
    rootUi.querySelector<HTMLSelectElement>("#proMiniSpeed")!.value = String(prefs.speed);
    rootUi.querySelector<HTMLSelectElement>("#proMiniRepeat")!.value = prefs.repeat;
    const language = api.currentAudio();
    const paused = language.includes("paused");
    const label = language.replace(" paused", "");
    rootUi.querySelector<HTMLElement>("#proMiniStatus")!.textContent = label === "none" ? "Ready to listen" : `${label} · ${position.surah}:${position.ayah}`;
    rootUi.querySelector<HTMLElement>("#proMiniPlayer")!.classList.toggle("is-idle", label === "none");
    const play = rootUi.querySelector<HTMLElement>(".pro-mini-play")!;
    play.textContent = !paused && label !== "none" ? "Ⅱ" : "▶";
    play.setAttribute("aria-label", !paused && label !== "none" ? "Pause audio" : "Play audio");
  }

  root.querySelector("#proSearchBtn")?.addEventListener("click", openSearch);
  root.querySelector("#proMoreBtn")?.addEventListener("click", () => openScreen("menu"));
  rootUi.querySelector("[data-close]")?.addEventListener("click", closeScreen);
  rootUi.querySelector("[data-close-search]")?.addEventListener("click", closeSearch);
  overlay.addEventListener("click", e => { if (e.target === overlay) closeScreen(); });
  searchOverlay.addEventListener("click", e => { if (e.target === searchOverlay) closeSearch(); });
  searchInput.addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => updateSearch(searchInput.value), 60); });
  searchInput.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      const results = parseSearch(searchInput.value);
      if (results[0]) { api.navigate(results[0].surah, results[0].ayah); closeSearch(); }
    }
  });
  searchResults.addEventListener("click", e => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-search-index]");
    if (!row) return;
    const item = searchRows[Number(row.dataset.searchIndex)];
    if (item) { api.navigate(item.surah, item.ayah); closeSearch(); }
  });

  rootUi.querySelector("#proVoiceSearch")?.addEventListener("click", () => startRecognition(true));
  function startRecognition(isSearch: boolean) {
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) { showToast("Voice input is not supported in this browser."); return; }
    const recognition = new Ctor();
    recognition.lang = prefs.appLanguage === "پښتو" ? "ps-AF" : prefs.appLanguage === "English" ? "en-US" : "ur-PK";
    recognition.interimResults = false; recognition.maxAlternatives = 1;
    recognition.onresult = (event: any) => {
      const words = String(event.results?.[0]?.[0]?.transcript || "").trim();
      if (isSearch) { searchInput.value = words; updateSearch(words); const row = parseSearch(words)[0]; if (row) { api.navigate(row.surah, row.ayah); closeSearch(); } }
      else runVoiceCommand(words);
    };
    recognition.onerror = (event: any) => showToast(`Voice input error: ${event.error || "not recognized"}`);
    try { recognition.start(); showToast(isSearch ? "Listening for a Surah or Ayah…" : "Listening for a playback command…"); }
    catch { showToast("Microphone could not start. Check browser permission."); }
  }
  function runVoiceCommand(raw: string) {
    const words = raw.toLocaleLowerCase();
    if (/pause|stop|rok|roko|روک|بند|ودر/.test(words)) api.miniAction("pause");
    else if (/play|start|chalao|چلا|پیل|اورید/.test(words)) api.miniAction("play");
    else if (/next|agla|اگلا|بل.*آیت/.test(words)) api.miniAction("next");
    else if (/previous|back|pichla|پچھلا|مخک/.test(words)) api.miniAction("previous");
    else {
      const direct = words.replace(/(?:open|kholo|کھولو|پرانيزئ|surah|sura)/g, "").trim();
      const row = parseSearch(direct)[0];
      if (row) api.navigate(row.surah, row.ayah); else showToast(`Could not understand: ${raw}`);
    }
  }

  rootUi.addEventListener("click", e => {
    const target = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!target) return;
    const removeSaved = (e.target as HTMLElement).closest<HTMLElement>("[data-remove-saved]");
    if (removeSaved) {
      e.preventDefault(); e.stopPropagation();
      const [surah, ayah] = removeSaved.dataset.removeSaved!.split(":").map(Number);
      const key = screen === "bookmarks" ? "quran-bookmarks" : "quran-favorites";
      const items: Array<{ surah: number; ayah?: number }> = saved(key, []);
      localStorage.setItem(key, JSON.stringify(items.filter(item => !(item.surah === surah && (!ayah || item.ayah === ayah)))));
      const last = saved("quran-last-bookmark", null as any);
      if (last && last.surah === surah && (!ayah || last.ayah === ayah)) localStorage.removeItem("quran-last-bookmark");
      renderScreen(); return;
    }
    const editNote = (e.target as HTMLElement).closest<HTMLElement>("[data-edit-note]");
    const removeNote = (e.target as HTMLElement).closest<HTMLElement>("[data-remove-note]");
    if (editNote) { e.preventDefault(); e.stopPropagation(); editAyahNote(editNote.dataset.editNote!); renderScreen(); return; }
    if (removeNote) {
      e.preventDefault(); e.stopPropagation();
      const key = removeNote.dataset.removeNote!;
      const notes = saved("quran-ayah-notes", {} as Record<string, string>); delete notes[key];
      const highlights = saved("quran-ayah-highlights", {} as Record<string, boolean>); delete highlights[key];
      localStorage.setItem("quran-ayah-notes", JSON.stringify(notes)); localStorage.setItem("quran-ayah-highlights", JSON.stringify(highlights));
      renderScreen(); return;
    }
    if (target.dataset.close !== undefined) { closeScreen(); return; }
    const goScreen = target.dataset.screen;
    if (goScreen) { e.preventDefault(); openScreen(goScreen); return; }
    if (target.dataset.pref) {
      const key = target.dataset.pref as keyof FeaturePrefs;
      const value: any = target.dataset.value;
      const num = Number(value);
      setPref(key, key === "speed" || key === "dailyGoal" || key === "sleepMinutes" ? num : value);
      return;
    }
    if (target.dataset.command) {
      const command = target.dataset.command;
      if (command === "voiceSearch") startRecognition(false);
      else if (command === "playParah") {
        const at = api.currentPosition();
        const juz = api.juz.find(row => row[3] === at.surah && row[4] <= at.ayah && (row[5] > at.surah || (row[5] === at.surah && row[6] >= at.ayah))) || api.juz[0];
        showParahChoices(juz);
      } else if (command === "continue") { const at = api.currentPosition(); api.navigate(at.surah, at.ayah); closeScreen(); }
      else if (command === "tutorial") renderTutorial(0);
      else if (command === "clearCache") clearOfflineCache();
      else if (command === "downloadOffline") { setPref("autoDownload", true); showToast("Offline Quran text and translations are downloading. Audio playback still needs internet."); }
      else if (command === "deleteOfflineAudio") { void clearOfflineAudio().then(() => { showToast("Downloaded audio deleted."); void refreshOfflineStats(); }); }
      else if (command === "feedback") location.href = "mailto:feedback@quran-reader.app?subject=Quran%20Reader%20Feedback";
      else if (command === "share") shareApp();
      else if (command === "skipTutorial") { localStorage.setItem("quran-pro-tutorial", "done"); closeScreen(); }
      else if (command === "tutorialNext") renderTutorial(Number(target.dataset.step) + 1);
      else if (command === "tutorialBack") renderTutorial(Math.max(0, Number(target.dataset.step) - 1));
      return;
    }
    if (target.dataset.goal === "parah") { setPref("dailyGoal", 1000); return; }
    if (target.dataset.searchIndex) return;
    if (target.dataset.openSaved) {
      const [surah, ayah] = target.dataset.openSaved.split(":").map(Number);
      api.navigate(surah, ayah); closeScreen(); return;
    }
    if (target.id === "proMiniTimer") {
      const timer = Number(prompt("Sleep timer minutes (5, 10, 15, 30)", "15"));
      if ([5, 10, 15, 30].includes(timer)) { setPref("sleepMinutes", timer); api.miniAction("sleep", timer); showToast(`Sleep timer set for ${timer} minutes.`); }
      return;
    }
  });
  rootUi.querySelector<HTMLSelectElement>("#proMiniSpeed")!.value = String(prefs.speed);
  rootUi.querySelector<HTMLSelectElement>("#proMiniSpeed")!.addEventListener("change", e => setPref("speed", Number((e.target as HTMLSelectElement).value)));
  rootUi.querySelector<HTMLSelectElement>("#proMiniRepeat")!.value = prefs.repeat;
  rootUi.querySelector<HTMLSelectElement>("#proMiniRepeat")!.addEventListener("change", e => setPref("repeat", (e.target as HTMLSelectElement).value as FeaturePrefs["repeat"]));
  rootUi.querySelector(".pro-mini-controls")!.addEventListener("click", e => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-mini]");
    if (button) api.miniAction(button.dataset.mini || "toggle");
  });
  rootUi.addEventListener("change", e => {
    const toggle = (e.target as HTMLElement).closest<HTMLInputElement>("[data-toggle]");
    if (toggle) { setPref(toggle.dataset.toggle as keyof FeaturePrefs, toggle.checked as any); return; }
    const select = (e.target as HTMLElement).closest<HTMLSelectElement>("[data-select]");
    if (select?.dataset.select === "reciter") setPref("reciter", select.value);
  });

  function showParahChoices(juz: JuzItem) {
    content.innerHTML = `<h3>Play Parah ${juz[0]}</h3><p class="pro-empty-hint">Choose the translation or Arabic recitation.</p><div class="pro-parah-actions"><button data-play-kind="ar">Arabic</button><button data-play-kind="ur">Urdu</button><button data-play-kind="ps">Pashto</button></div>`;
    content.querySelectorAll<HTMLButtonElement>("[data-play-kind]").forEach(button => button.addEventListener("click", () => {
      api.playRange(button.dataset.playKind as "ar" | "ur" | "ps", juz[3], juz[4], juz[5], juz[6]); closeScreen();
    }));
  }
  async function clearOfflineCache() {
    if (!("caches" in window)) { showToast("Offline cache is not available in this browser."); return; }
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("quran-corpus-")).map(key => caches.delete(key)));
    showToast("Offline Quran cache cleared.");
  }
  async function shareApp() {
    const data = { title: "Quran Reader", text: "Read and listen to the Quran", url: location.href };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(location.href); showToast("App link copied."); } }
    catch { showToast("Sharing was cancelled."); }
  }
  function renderTutorial(step: number) {
    const slides = [
      ["Find your place", "Search a Surah, Parah, or direct Ayah reference.", "⌕"],
      ["Read your way", "Change theme, text size, and translation visibility in Settings.", "۞"],
      ["Listen and keep progress", "Use the mini-player, save Ayat, and follow your daily reading goal.", "♫"],
    ];
    if (step >= slides.length) { localStorage.setItem("quran-pro-tutorial", "done"); closeScreen(); return; }
    const [title, body, symbol] = slides[step];
    content.innerHTML = `<div class="pro-tutorial-art">${symbol}</div><small>STEP ${step + 1} OF 3</small><h3>${title}</h3><p>${body}</p><div class="pro-tutorial-dots">${slides.map((_, i) => `<i class="${i === step ? "active" : ""}"></i>`).join("")}</div><div class="pro-tutorial-actions"><button class="pro-wide-action" data-command="skipTutorial">Skip</button><button class="pro-primary-action" data-command="tutorialNext" data-step="${step}">${step === 2 ? "Get started" : "Next"}</button></div>`;
  }

  root.addEventListener("click", e => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-audio-surah],[data-audio-parah]");
    if (!button) return;
    e.preventDefault(); e.stopPropagation();
    const refs: Array<{surah:number;ayah:number}> = [];
    const surahN = Number(button.dataset.audioSurah);
    if (surahN) {
      const surah = api.surahs.find(item => item.n === surahN);
      if (surah) for (let ayah = 1; ayah <= surah.count; ayah++) refs.push({surah:surahN,ayah});
    } else {
      const juz = api.juz.find(item => item[0] === Number(button.dataset.audioParah));
      if (juz) {
        const first = ordinal(juz[3], juz[4]), last = ordinal(juz[5], juz[6]);
        for (let position = first; position <= last; position++) {
          let offset = position;
          for (const surah of api.surahs) { if (offset <= surah.count) { refs.push({surah:surah.n,ayah:offset}); break; } offset -= surah.count; }
        }
      }
    }
    if (refs.length) void startAudioDownload(refs, button);
  });

  root.addEventListener("click", e => {
    const bookmark = (e.target as HTMLElement).closest<HTMLElement>("[data-pro-bookmark]");
    const done = (e.target as HTMLElement).closest<HTMLElement>("[data-pro-done]");
    const favorite = (e.target as HTMLElement).closest<HTMLElement>("[data-pro-favorite]");
    const note = (e.target as HTMLElement).closest<HTMLElement>("[data-pro-note]");
    const highlight = (e.target as HTMLElement).closest<HTMLElement>("[data-pro-highlight]");
    if (note) {
      e.preventDefault(); e.stopPropagation();
      editAyahNote(note.dataset.proNote!);
    }
    if (highlight) {
      e.preventDefault(); e.stopPropagation();
      const key = highlight.dataset.proHighlight!;
      const highlights = saved("quran-ayah-highlights", {} as Record<string, boolean>);
      if (highlights[key]) delete highlights[key]; else highlights[key] = true;
      localStorage.setItem("quran-ayah-highlights", JSON.stringify(highlights));
      applyHighlight(key, !!highlights[key]);
      showToast(highlights[key] ? "Ayah highlighted." : "Highlight removed.");
    }
    if (bookmark) {
      const [surah, ayah] = bookmark.dataset.proBookmark!.split(":").map(Number);
      const key = "quran-bookmarks"; const items: Array<{ surah: number; ayah: number }> = saved(key, []);
      const last = saved("quran-last-bookmark", null as any);
      const isLast = last?.surah === surah && last?.ayah === ayah;
      const has = items.some(item => item.surah === surah && item.ayah === ayah) || isLast;
      localStorage.setItem(key, JSON.stringify(has ? items.filter(item => !(item.surah === surah && item.ayah === ayah)) : [...items, { surah, ayah }]));
      if (has && isLast) localStorage.removeItem("quran-last-bookmark");
      bookmark.classList.toggle("saved", !has); showToast(has ? "Bookmark removed." : "Ayah bookmarked.");
    }
    if (done) {
      e.preventDefault(); e.stopPropagation();
      const [surah, ayah] = done.dataset.proDone!.split(":").map(Number);
      markAyahDone(surah, ayah); done.classList.add("saved"); done.textContent = "Done ✓"; done.setAttribute("aria-pressed", "true");
      showToast("Sabaq marked as done."); document.dispatchEvent(new CustomEvent("quran:pro-progress-updated"));
    }
    if (favorite) {
      const surah = Number(favorite.dataset.proFavorite); const key = "quran-favorites";
      const items: Array<{ surah: number }> = saved(key, []); const has = items.some(item => item.surah === surah);
      localStorage.setItem(key, JSON.stringify(has ? items.filter(item => item.surah !== surah) : [...items, { surah }]));
      favorite.classList.toggle("saved", !has); showToast(has ? "Favorite removed." : "Surah added to Favorites.");
    }
  });

  function editAyahNote(key: string) {
    const notes = saved("quran-ayah-notes", {} as Record<string, string>);
    const value = prompt(`Personal note for Ayah ${key} (leave blank to remove):`, notes[key] || "");
    if (value === null) return;
    const clean = value.trim();
    if (clean) notes[key] = clean; else delete notes[key];
    localStorage.setItem("quran-ayah-notes", JSON.stringify(notes));
    showToast(clean ? "Ayah note saved on this device." : "Ayah note removed.");
  }
  function applyHighlight(key: string, enabled: boolean) {
    const [surah, ayah] = key.split(":");
    root.querySelector<HTMLElement>(`.verse[data-real="${surah}"][data-ayah="${ayah}"]`)?.classList.toggle("pro-ayah-highlight", enabled);
    root.querySelector<HTMLElement>(`[data-pro-highlight="${key}"]`)?.classList.toggle("saved", enabled);
  }
  root.addEventListener("quran:pro-read-position", event => {
    const position = (event as CustomEvent<{ surah: number; ayah: number }>).detail;
    if (!position) return;
    updateMini();
    if (prefs.autoBookmark) {
      try { localStorage.setItem("quran-last-bookmark", JSON.stringify(position)); } catch {}
      root.querySelector<HTMLElement>(`[data-pro-bookmark="${position.surah}:${position.ayah}"]`)?.classList.add("saved");
    }
    rootUi.dispatchEvent(new CustomEvent("quran:pro-progress-updated"));
  });
  rootUi.addEventListener("quran:pro-player-state", updateMini);

  // Hydrate bookmark/favorite indicators on existing verse and Surah controls.
  const hydrateSaved = () => {
    const bookmarks: Array<{ surah: number; ayah: number }> = saved("quran-bookmarks", []);
    const last = saved("quran-last-bookmark", null as any);
    if (last && !bookmarks.some(item => item.surah === last.surah && item.ayah === last.ayah)) bookmarks.push(last);
    const favorites: Array<{ surah: number }> = saved("quran-favorites", []);
    root.querySelectorAll<HTMLElement>("[data-pro-bookmark]").forEach(button => {
      const [surah, ayah] = button.dataset.proBookmark!.split(":").map(Number);
      button.classList.toggle("saved", bookmarks.some(item => item.surah === surah && item.ayah === ayah));
    });
    root.querySelectorAll<HTMLElement>("[data-pro-favorite]").forEach(button => button.classList.toggle("saved", favorites.some(item => item.surah === Number(button.dataset.proFavorite))));
    const highlights = saved("quran-ayah-highlights", {} as Record<string, boolean>);
    root.querySelectorAll<HTMLElement>("[data-pro-highlight]").forEach(button => applyHighlight(button.dataset.proHighlight!, !!highlights[button.dataset.proHighlight!]));
  };
  new MutationObserver(hydrateSaved).observe(root, { childList: true, subtree: true });

  // A brief touch gesture changes the active Sabaq without smooth scrolling.
  let touchX = 0; let touchY = 0;
  root.addEventListener("touchstart", e => { touchX = e.changedTouches[0].clientX; touchY = e.changedTouches[0].clientY; }, { passive: true });
  root.addEventListener("touchend", e => {
    if ((e.target as HTMLElement).closest(".pro-overlay, .pro-mini-player, input, button, select")) return;
    const dx = e.changedTouches[0].clientX - touchX; const dy = e.changedTouches[0].clientY - touchY;
    if (Math.abs(dx) < 90 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    const at = api.currentPosition(); const idx = ordinal(at.surah, at.ayah);
    const next = Math.max(1, Math.min(6236, idx + (dx < 0 ? 1 : -1)));
    let count = 0; for (const surah of api.surahs) { if (next <= count + surah.count) { api.navigate(surah.n, next - count); break; } count += surah.count; }
  }, { passive: true });

  // Let the legacy reader controls publish the single source of truth to the dock.
  document.addEventListener("quran:pro-player-update", updateMini);
  document.addEventListener("quran:pro-audio-progress", event => {
    const detail = (event as CustomEvent<{ percent: number; current: string; duration: string }>).detail;
    const bar = rootUi.querySelector<HTMLElement>("#proMiniProgress");
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, detail?.percent || 0))}%`;
    const status = rootUi.querySelector<HTMLElement>("#proMiniStatus");
    if (status && detail) status.dataset.progress = `${detail.current} / ${detail.duration}`;
  });
  document.addEventListener("quran:pro-progress-updated", () => { if (screen === "dashboard") renderDashboard(); });
  (Object.keys(prefs) as Array<keyof FeaturePrefs>).forEach(key => api.settingChanged(key, prefs[key] as any));
  applyLanguage(prefs.appLanguage);
  updateMini();
  try { if (!localStorage.getItem("quran-pro-tutorial")) { setTimeout(() => openScreen("tutorial"), 500); } } catch {}
}
