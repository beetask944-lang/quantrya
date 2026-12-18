import { Fragment, type ReactNode } from "react";

// Only these two inline styles are recognised; HTML is always rendered as text.
function inline(text: string, depth = 0): ReactNode {
  if (depth > 2) return text;
  return text.split(/(\*\*[\s\S]+?\*\*|==[\s\S]+?==)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{inline(part.slice(2, -2), depth + 1)}</strong>;
    if (part.startsWith("==") && part.endsWith("==")) return <mark key={index} className="rounded-sm bg-accent text-accent-foreground px-0.5">{inline(part.slice(2, -2), depth + 1)}</mark>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

export function ChatText({ text }: { text: string }) {
  return <div translate="no" className="space-y-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{text.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{inline(paragraph)}</p>)}</div>;
}