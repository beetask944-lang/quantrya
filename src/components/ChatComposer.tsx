import { useRef } from "react";
import { Bold, Highlighter, Pilcrow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChatText } from "./ChatText";

export function ChatComposer({ value, onChange, disabled = false, placeholder }: { value: string; onChange: (value: string) => void; disabled?: boolean; placeholder: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  function format(marker: string) {
    const field = ref.current;
    if (!field) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const selection = value.slice(start, end);
    const replacement = marker === "\n\n" ? "\n\n" : marker + selection + marker;
    onChange(value.slice(0, start) + replacement + value.slice(end));
    requestAnimationFrame(() => {
      field.focus();
      const next = start + marker.length;
      field.setSelectionRange(next, next + (marker === "\n\n" ? 0 : selection.length));
    });
  }
  return <div className="min-w-0 flex-1 space-y-1">
    <div className="flex items-center gap-1" role="toolbar" aria-label="Message formatting">
      <Button type="button" variant="ghost" size="icon" className="size-7" disabled={disabled} aria-label="Bold text" title="Bold text" onMouseDown={e => e.preventDefault()} onClick={() => format("**")}><Bold className="size-4" /></Button>
      <Button type="button" variant="ghost" size="icon" className="size-7" disabled={disabled} aria-label="Highlight text" title="Highlight text" onMouseDown={e => e.preventDefault()} onClick={() => format("==")}><Highlighter className="size-4" /></Button>
      <Button type="button" variant="ghost" size="icon" className="size-7" disabled={disabled} aria-label="New paragraph" title="New paragraph" onMouseDown={e => e.preventDefault()} onClick={() => format("\n\n")}><Pilcrow className="size-4" /></Button>
    </div>
    <textarea ref={ref} aria-label={placeholder} value={value} onChange={e => onChange(e.target.value)} disabled={disabled} placeholder={placeholder} rows={2} maxLength={10000} className="block w-full min-w-0 max-h-32 resize-y rounded-md border border-input bg-background px-2 py-2 text-sm text-foreground placeholder:text-muted-foreground" />
    {(value.includes("**") || value.includes("==")) && <div aria-label="Message preview" className="max-h-20 overflow-auto text-sm text-muted-foreground"><ChatText text={value} /></div>}
  </div>;
}