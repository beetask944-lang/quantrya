import { describe, expect, test } from "bun:test";
import { matchLanguage, resolveLanguage } from "../src/i18n/languages";

describe("language detection", () => {
  test("device language is used when supported", () => {
    expect(resolveLanguage(null, ["fr-FR"])).toBe("fr");
    expect(resolveLanguage(null, ["th-TH"])).toBe("th");
    expect(resolveLanguage(null, ["zh-Hans-CN"])).toBe("zh");
    expect(resolveLanguage(null, ["tl-PH"])).toBe("fil");
  });
  test("unsupported device language falls back to English", () => {
    expect(resolveLanguage(null, ["de-DE", "ja"])).toBe("en");
  });
  test("manual choice beats device language", () => {
    expect(resolveLanguage("ar", ["fr-FR"])).toBe("ar");
  });
  test("invalid saved value is ignored", () => {
    expect(matchLanguage("xx")).toBeNull();
    expect(resolveLanguage("xx", ["es-MX"])).toBe("es");
  });
});
