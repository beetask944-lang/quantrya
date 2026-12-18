import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { LANGUAGES, LANG_STORAGE_KEY, resolveLanguage, type LangCode } from "./languages";
import { applyDictionary } from "./dom-translator";

const loaders = import.meta.glob<Record<string, string>>("./locales/*.json", { import: "default" });
const cache: Partial<Record<LangCode, Record<string, string>>> = {};
async function load(code: LangCode) {
  if (code === "en") return null;
  return (cache[code] ??= await loaders[`./locales/${code}.json`]!());
}

const Ctx = createContext<{ lang: LangCode; setLang: (c: LangCode) => void }>({ lang: "en", setLang: () => {} });
export const useLanguage = () => useContext(Ctx);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LangCode>("en");
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(LANG_STORAGE_KEY); } catch { /* storage blocked */ }
    setLangState(resolveLanguage(saved, navigator.languages?.length ? navigator.languages : [navigator.language]));
  }, []);
  useEffect(() => {
    let live = true;
    const meta = LANGUAGES.find(l => l.code === lang)!;
    document.documentElement.lang = lang;
    document.documentElement.dir = meta.dir;
    load(lang).then(d => { if (live) applyDictionary(d); });
    return () => { live = false; };
  }, [lang]);
  const setLang = useCallback((c: LangCode) => {
    try { localStorage.setItem(LANG_STORAGE_KEY, c); } catch { /* storage blocked */ }
    setLangState(c);
  }, []);
  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>;
}
