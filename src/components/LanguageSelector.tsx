import { Check, Globe } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { LANGUAGES } from "@/i18n/languages";
import { useLanguage } from "@/i18n/I18nProvider";

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const { lang, setLang } = useLanguage();
  const current = LANGUAGES.find(l => l.code === lang)!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size={compact ? "icon" : "sm"} className="notranslate shrink-0 gap-1.5 rounded-full" aria-label="Language" translate="no">
          <Globe className="size-4" />{!compact && <span className="max-w-24 truncate">{current.name}</span>}
        </Button>
      </DropdownMenuTrigger>
      {/* .lang-menu keeps every language on the same side of the list, Arabic included. */}
      <DropdownMenuContent align="end" className="lang-menu notranslate z-[100] min-w-44" translate="no">
        {LANGUAGES.map(l => (
          <DropdownMenuItem key={l.code} onSelect={() => setLang(l.code)} className={`justify-between gap-3 ${l.code === lang ? "font-semibold text-primary" : ""}`}>
            <span className="min-w-0 truncate">{l.name}</span>
            {l.code === lang && <Check className="size-4 shrink-0" aria-hidden />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
