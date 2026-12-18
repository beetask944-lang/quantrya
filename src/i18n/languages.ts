export const LANGUAGES = [
  { code: "en", name: "English", dir: "ltr" },
  { code: "fr", name: "Français", dir: "ltr" },
  { code: "es", name: "Español", dir: "ltr" },
  { code: "nl", name: "Nederlands", dir: "ltr" },
  { code: "ar", name: "العربية", dir: "rtl" },
  { code: "th", name: "ไทย", dir: "ltr" },
  { code: "vi", name: "Tiếng Việt", dir: "ltr" },
  { code: "fil", name: "Filipino", dir: "ltr" },
  { code: "zh", name: "简体中文", dir: "ltr" },
] as const;
export type LangCode = (typeof LANGUAGES)[number]["code"];
export const LANG_STORAGE_KEY = "quantyra.language";

/** Maps a BCP-47 tag (e.g. "fr-CA", "zh-Hans-CN", "tl-PH") to a supported language, or null. */
export function matchLanguage(tag: string | null | undefined): LangCode | null {
  if (!tag) return null;
  const base = tag.toLowerCase().split(/[-_]/)[0];
  if (base === "tl" || base === "fil") return "fil";
  return LANGUAGES.some(l => l.code === base) ? (base as LangCode) : null;
}

/** Manual choice wins; otherwise the first supported device language; otherwise English. */
export function resolveLanguage(saved: string | null, deviceTags: readonly string[]): LangCode {
  const manual = matchLanguage(saved);
  if (manual) return manual;
  for (const t of deviceTags) { const m = matchLanguage(t); if (m) return m; }
  return "en";
}
