// Translates rendered English UI text in place using a local dictionary, and restores it on switch back.
const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "CODE", "PRE", "SVG"]);
type Rec = { src: string; out: string };
const texts = new WeakMap<Text, Rec>();
const attrs = new WeakMap<Element, Record<string, Rec>>();
let dict: Record<string, string> | null = null;
let observer: MutationObserver | null = null;

function lookup(s: string): string | null {
  if (!dict) return null;
  const t = s.replace(/\s+/g, " ").trim();
  if (!t) return null;
  const hit = dict[t];
  if (!hit) return null;
  const lead = s.match(/^\s*/)![0], trail = s.match(/\s*$/)![0];
  return lead + hit + trail;
}
function skipped(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (SKIP.has(e.tagName.toUpperCase()) || e.getAttribute("translate") === "no" || e.classList.contains("notranslate") || (e as HTMLElement).isContentEditable) return true;
  }
  return false;
}
function doText(n: Text) {
  const cur = n.nodeValue ?? "";
  let rec = texts.get(n);
  if (!rec || cur !== rec.out) { rec = { src: cur, out: cur }; texts.set(n, rec); }
  const next = (dict && lookup(rec.src)) || rec.src;
  if (next !== cur) { rec.out = next; n.nodeValue = next; } else rec.out = cur;
}
function doAttrs(el: Element) {
  let recs = attrs.get(el);
  for (const a of ATTRS) {
    const cur = el.getAttribute(a);
    if (cur == null) continue;
    recs ??= {}; attrs.set(el, recs);
    let rec = recs[a];
    if (!rec || cur !== rec.out) rec = recs[a] = { src: cur, out: cur };
    const next = (dict && lookup(rec.src)) || rec.src;
    rec.out = next;
    if (next !== cur) el.setAttribute(a, next);
  }
}
function walk(root: Node) {
  if (root.nodeType === 3) { if (!skipped(root.parentElement)) doText(root as Text); return; }
  if (root.nodeType !== 1 || skipped(root as Element)) return;
  doAttrs(root as Element);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: n => n.nodeType === 1 && (SKIP.has((n as Element).tagName.toUpperCase()) || (n as Element).getAttribute("translate") === "no" || (n as Element).classList.contains("notranslate")) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === 3 ? doText(n as Text) : doAttrs(n as Element);
}

export function applyDictionary(next: Record<string, string> | null) {
  dict = next;
  observer?.disconnect();
  walk(document.body);
  if (!dict) { observer = null; return; }
  observer = new MutationObserver(muts => {
    observer!.disconnect();
    for (const m of muts) {
      if (m.type === "characterData") { if (!skipped(m.target.parentElement)) doText(m.target as Text); }
      else if (m.type === "attributes") { if (!skipped(m.target as Element)) doAttrs(m.target as Element); }
      else m.addedNodes.forEach(walk);
    }
    observer!.observe(document.body, OPTS);
  });
  observer.observe(document.body, OPTS);
}
const OPTS: MutationObserverInit = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] };

/** Translate a plain string imperatively (e.g. window.confirm text). */
export function translateString(s: string): string { return lookup(s) ?? s; }
