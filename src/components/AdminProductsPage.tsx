import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Plus, Pencil, Save, Upload, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { getCloudToken } from "@/lib/demo-auth";
import { INSTRUMENTS, type Instrument } from "@/lib/markets";
import { PRODUCT_CATEGORIES, PRODUCT_LABELS, productSchema, activeProducts, deletedProducts, type InvestmentProduct } from "@/lib/product-catalog";
import { adminListProducts, saveInvestmentProduct, uploadProductImage, deleteInvestmentProducts, clearInvestmentProducts } from "@/lib/products.functions";
import { ProductPhoto } from "@/components/ProductPhoto";
import { InstrumentIcon } from "@/components/InstrumentIcon";
import { notifyProductUpdate } from "@/lib/product-live";

import { Checkbox } from "@/components/ui/checkbox";
const PRODUCT_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
type ProductImageType = typeof PRODUCT_IMAGE_TYPES[number];
const isProductImageType = (type: string): type is ProductImageType => PRODUCT_IMAGE_TYPES.some(value => value === type);
const DEFAULT_SOURCES: Record<string, string> = { "BTC/USDT": "bitcoin", "ETH/USDT": "ethereum", "USDT/USD": "tether", "BNB/USDT": "binancecoin", "SOL/USDT": "solana", "XRP/USDT": "ripple", "ADA/USDT": "cardano", "DOGE/USDT": "dogecoin", "TON/USDT": "the-open-network", "MATIC/USDT": "polygon-ecosystem-token", "LTC/USDT": "litecoin", "XMR/USDT": "monero", "XAU/USD": "GC=F", "XAG/USD": "SI=F", "XPT/USD": "PL=F", WTI: "CL=F", BRENT: "BZ=F", NATGAS: "NG=F", COPPER: "HG=F", COFFEE: "KC=F", COCOA: "CC=F", WHEAT: "ZW=F" };
const builtins: InvestmentProduct[] = INSTRUMENTS.map(i => ({ sym: i.sym, name: i.name, category: i.investmentCategory ?? i.cls, sourceSymbol: DEFAULT_SOURCES[i.sym] ?? i.sym, digits: i.digits, unit: i.unit ?? "", photo: "", logo: "", description: "", status: "active" }));
const blank = (category: InvestmentProduct["category"]): InvestmentProduct => ({ sym: "", name: "", category, sourceSymbol: "", digits: 2, unit: "", photo: "", logo: "", description: "", status: "active" });

export function AdminProductsPage({ deletedView = false }: { deletedView?: boolean }) {
  const remove = useServerFn(deleteInvestmentProducts);
  const clear = useServerFn(clearInvestmentProducts);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmation, setConfirmation] = useState<{ products: InvestmentProduct[]; all: boolean } | null>(null);
  const load = useServerFn(adminListProducts);
  const save = useServerFn(saveInvestmentProduct);
  const upload = useServerFn(uploadProductImage);
  const [overrides, setOverrides] = useState<InvestmentProduct[]>([]);
  const [category, setCategory] = useState<InvestmentProduct["category"]>("forex");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<InvestmentProduct | null>(null);
  const [existing, setExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkFiles, setBulkFiles] = useState<File[]>([]);
  const [bulkUploaded, setBulkUploaded] = useState<Record<string, { value: string; preview: string }>>({});
  const [bulkSaved, setBulkSaved] = useState<string[]>([]);
  const [bulkProgress, setBulkProgress] = useState(0);
  useEffect(() => {
    const token = getCloudToken();
    if (!token) { setLoading(false); setError("Please sign in again to manage products."); return; }
    let alive = true;
    const refresh = () => load({ data: { token } }).then(products => {
      if (!alive) return;
      setOverrides(products);
      setPreviews(previous => {
        const next = { ...previous };
        for (const product of products) {
          if (product.photo) next[product.photo] = product.photoPreview;
          if (product.logo) next[product.logo] = product.logoPreview;
        }
        return next;
      });
    }).catch(() => { if (alive) setError("Unable to load products."); }).finally(() => { if (alive) setLoading(false); });
    void refresh();
    const timer = setInterval(refresh, 3000);
    return () => { alive = false; clearInterval(timer); };
  }, [load]);
  const all = new Map(builtins.map(p => [p.sym, p]));
  overrides.forEach(p => all.set(p.sym, p));
  const products = deletedView ? deletedProducts([...all.values()]) : activeProducts([...all.values()]);
  const rows = products.filter(p => (deletedView || p.category === category) && `${p.name} ${p.sym}`.toLowerCase().includes(search.toLowerCase()));
  const selectedProducts = selected.map(sym => products.find(product => product.sym === sym)).filter((product): product is InvestmentProduct => Boolean(product));

  function productInstrument(product: InvestmentProduct): Instrument {
    const resolve = (value: string) => previews[value] || (value.startsWith("storage:") ? "" : value);
    return { sym: product.sym, name: product.name, cls: product.category === "agriculture" ? "commodities" : product.category === "real-estate" ? "stocks" : product.category, investmentCategory: product.category === "agriculture" || product.category === "real-estate" ? product.category : undefined, price: 0, change: 0, digits: product.digits, photo: resolve(product.photo), logo: resolve(product.logo) };
  }

  function update<K extends keyof InvestmentProduct>(key: K, value: InvestmentProduct[K]) { setEditing(prev => prev ? { ...prev, [key]: value } : null); }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const parsed = productSchema.safeParse(editing);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check the product details."); return; }
    if (!existing && all.has(editing.sym)) { setError("That symbol already exists. Edit the existing product instead."); return; }
    const token = getCloudToken();
    if (!token) { setError("Please sign in again."); return; }
    setBusy(true); setError("");
    try {
      await save({ data: { token, product: parsed.data } });
      setPreviews(previous => ({ ...previous,
        [parsed.data.photo]: parsed.data.photo.startsWith("storage:") ? `/api/public/product-image?path=${encodeURIComponent(parsed.data.photo.slice(8))}` : parsed.data.photo,
        [parsed.data.logo]: parsed.data.logo.startsWith("storage:") ? `/api/public/product-image?path=${encodeURIComponent(parsed.data.logo.slice(8))}` : parsed.data.logo,
      }));
      notifyProductUpdate();
      setOverrides(await load({ data: { token } })); setEditing(null); setNotice("Product saved.");
    } catch { setError("Unable to save product. Please try again."); }
    finally { setBusy(false); }
  }
  async function photo(file: File | undefined, key: "photo" | "logo") {
    if (!file) return;
    const type = file.type;
    if (type !== "image/png" && type !== "image/jpeg" && type !== "image/webp") { setError("Select a PNG, JPG or WebP image."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("Photos must be smaller than 5 MB."); return; }
    const token = getCloudToken(); if (!token) return;
    setBusy(true); setError("");
    try {
      const content = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1] ?? ""); reader.onerror = reject; reader.readAsDataURL(file); });
      const result = await upload({ data: { token, content, type } });
      update(key, result.value); setPreviews(prev => ({ ...prev, [result.value]: result.preview }));
    } catch { setError("Unable to upload image. Please try again."); }
    finally { setBusy(false); }
  }

  function chooseBulkFiles(files: FileList | null) {
    if (!files) return;
    const next = Array.from(files);
    if (next.length !== selectedProducts.length) {
      setBulkFiles([]);
      setError(`Choose exactly ${selectedProducts.length} images to match the selected products.`);
      return;
    }
    const invalid = next.find(file => !isProductImageType(file.type) || file.size > 5 * 1024 * 1024);
    if (invalid) {
      setBulkFiles([]);
      setError(`${invalid.name}: choose a PNG, JPG or WebP image smaller than 5 MB.`);
      return;
    }
    setError("");
    setBulkFiles(next);
    setBulkUploaded({});
    setBulkSaved([]);
    setBulkProgress(0);
  }

  async function bulkUploadPhotos() {
    const token = getCloudToken();
    if (!token) { setError("Please sign in again."); return; }
    if (bulkFiles.length !== selectedProducts.length || !selectedProducts.length) {
      setError(`Choose exactly ${selectedProducts.length} images to match the selected products.`);
      return;
    }

    setBusy(true);
    setError("");
    const uploaded = { ...bulkUploaded };
    const saved = new Set(bulkSaved);
    try {
      for (let index = 0; index < selectedProducts.length; index += 1) {
        const product = selectedProducts[index];
        if (saved.has(product.sym)) continue;
        try {
          let image = uploaded[product.sym];
          if (!image) {
            const file = bulkFiles[index];
            if (!file || !isProductImageType(file.type)) throw new Error("Select a PNG, JPG or WebP image.");
            const content = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
            image = await upload({ data: { token, content, type: file.type } });
            uploaded[product.sym] = image;
            setBulkUploaded({ ...uploaded });
          }
          const parsed = productSchema.safeParse({ ...product, photo: image.value });
          if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the product details.");
          await save({ data: { token, product: parsed.data } });
          setPreviews(previous => ({ ...previous, [image.value]: image.preview }));
          saved.add(product.sym);
          setBulkSaved([...saved]);
          setBulkProgress(saved.size);
        } catch (err) {
          const detail = err instanceof Error ? err.message : "Unable to upload this image.";
          setError(`Stopped at ${product.name} (${index + 1} of ${selectedProducts.length}): ${detail}`);
          return;
        }
      }

      notifyProductUpdate();
      setOverrides(await load({ data: { token } }));
      setNotice(`${selectedProducts.length} product photos uploaded in selection order.`);
      setSelected([]);
      setBulkOpen(false);
      setBulkFiles([]);
      setBulkUploaded({});
      setBulkSaved([]);
      setBulkProgress(0);
    } catch (err) {
      setError(err instanceof Error ? `Photos were saved, but the product list could not be refreshed: ${err.message}` : "Photos were saved, but the product list could not be refreshed.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeletion() {
    const token = getCloudToken();
    if (!token || !confirmation || busy) return;
    setBusy(true); setError("");
    try {
      if (deletedView) await clear({ data: { token, symbols: confirmation.products.map(p => p.sym), all: confirmation.all } });
      else await remove({ data: { token, products: confirmation.products } });
      setOverrides(await load({ data: { token } }));
      notifyProductUpdate(); setSelected([]); setConfirmation(null);
      setNotice(deletedView ? "Products permanently cleared." : "Products moved to Deleted.");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to update products."); }
    finally { setBusy(false); }
  }
  return <div className="max-w-6xl space-y-6">
    <Link to="/admin/settings" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="size-4" />Back to settings</Link>
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="min-w-0 break-words text-xl font-bold sm:text-2xl">{deletedView ? "Deleted Products" : "Investment Products"}</h1>{!deletedView && <Button onClick={() => { setExisting(false); setError(""); setEditing(blank(category)); }}><Plus />Add product</Button>}</div>
    <div className="flex flex-wrap gap-2"><Button variant={deletedView ? "outline" : "default"} asChild><Link to="/admin/settings/products">Products</Link></Button><Button variant={deletedView ? "default" : "outline"} asChild><Link to="/admin/settings/deleted-products"><Trash2 />Deleted</Link></Button></div>
    {!deletedView && <div className="flex flex-wrap gap-2">{PRODUCT_CATEGORIES.map(c => <Button key={c} variant={c === category ? "default" : "outline"} onClick={() => { setCategory(c); setSelected([]); }}>{PRODUCT_LABELS[c]} <span className="text-xs opacity-70">{products.filter(p => p.category === c).length}</span></Button>)}</div>}
    <div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm"><Checkbox aria-label="Select all displayed products" disabled={!rows.length || busy} checked={rows.length > 0 && rows.every(p => selected.includes(p.sym))} onCheckedChange={checked => setSelected(checked ? rows.map(p => p.sym) : [])} />Select all</label><span className="text-xs text-muted-foreground">{selected.length} selected</span>{!deletedView && <Button variant="outline" size="sm" disabled={!selectedProducts.length || busy} onClick={() => { setError(""); setBulkFiles([]); setBulkUploaded({}); setBulkSaved([]); setBulkProgress(0); setBulkOpen(true); }}><Upload />Bulk upload photos</Button>}<Button variant="destructive" size="sm" disabled={!selected.length || busy} onClick={() => setConfirmation({ products: products.filter(p => selected.includes(p.sym)), all: false })}><Trash2 />{deletedView ? "Clear selected" : "Delete selected"}</Button>{deletedView && <Button variant="outline" size="sm" disabled={!products.length || busy} onClick={() => setConfirmation({ products, all: true })}>Clear all</Button>}</div>
    <div className="relative max-w-md"><Search className="absolute left-3 top-3 size-4 text-muted-foreground" /><Input aria-label="Search products" className="pl-9" placeholder="Search products" value={search} onChange={e => setSearch(e.target.value)} /></div>
    {notice && <p role="status" className="text-sm text-success">{notice}</p>}{error && !editing && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {loading ? <p className="text-sm text-muted-foreground">Loading products…</p> : <div className="divide-y divide-border border-y border-border">{rows.map(p => <div key={p.sym} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4"><div className="flex min-w-0 items-center gap-3 sm:gap-4"><Checkbox aria-label={`Select ${p.name}`} disabled={busy} checked={selected.includes(p.sym)} onCheckedChange={checked => setSelected(prev => checked ? [...prev, p.sym] : prev.filter(sym => sym !== p.sym))} />{selected.includes(p.sym) && <span aria-label={`Selection order ${selected.indexOf(p.sym) + 1}`} className="-ml-2 grid size-5 shrink-0 place-items-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">{selected.indexOf(p.sym) + 1}</span>}<div className="relative w-20 shrink-0 sm:w-28"><ProductPhoto inst={productInstrument(p)} className="aspect-[4/3] w-full rounded-md border border-border" /><div className="absolute -bottom-1 -right-1 rounded-md border-2 border-card bg-card"><InstrumentIcon inst={productInstrument(p)} size={28} /></div></div><div className="min-w-0 flex-1"><h2 className="break-words text-sm font-semibold sm:text-base">{p.name}</h2><p className="mt-1 break-words text-xs text-muted-foreground">{p.sym} · {PRODUCT_LABELS[p.category]} · {p.sourceSymbol}</p></div></div><div className="flex flex-col gap-2 sm:flex-row">{!deletedView && <Button variant="outline" size="sm" title={`Edit ${p.name}`} aria-label={`Edit ${p.name}`} disabled={busy} onClick={() => { setExisting(true); setEditing({ ...p }); setError(""); }}><Pencil /><span className="hidden sm:inline">Edit</span></Button> }<Button variant="ghost" size="icon" disabled={busy} title={deletedView ? `Clear ${p.name}` : `Delete ${p.name}`} aria-label={deletedView ? `Clear ${p.name}` : `Delete ${p.name}`} className="size-8 text-destructive" onClick={() => setConfirmation({ products: [p], all: false })}><Trash2 /></Button></div></div>)}{!rows.length && <p className="py-10 text-center text-muted-foreground">No products found.</p>}</div>}
    <Dialog open={bulkOpen} onOpenChange={open => { if (!busy) { setBulkOpen(open); if (!open) setError(""); } }}><DialogContent className="admin-content w-[calc(100%-1.5rem)] max-h-[90dvh] overflow-y-auto rounded-lg sm:max-w-xl"><DialogHeader><DialogTitle>Bulk upload product photos</DialogTitle><DialogDescription>Select images in the order you want them assigned. Product order follows the order you selected products on this page.</DialogDescription></DialogHeader><label className="block space-y-2 text-sm font-medium">Choose {selectedProducts.length} images<Input aria-label="Choose product photos in order" type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={busy || bulkSaved.length > 0 || Object.keys(bulkUploaded).length > 0} onChange={event => { chooseBulkFiles(event.currentTarget.files); event.currentTarget.value = ""; }} /></label><div className="max-h-64 space-y-2 overflow-y-auto rounded-md border border-border p-3">{selectedProducts.map((product, index) => <div key={product.sym} className="flex min-w-0 items-center gap-3 text-sm"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{index + 1}</span><span className="min-w-0 flex-1 truncate font-medium">{product.name}</span><span className="max-w-[45%] truncate text-xs text-muted-foreground">{bulkFiles[index]?.name ?? "Choose image"}</span>{bulkSaved.includes(product.sym) && <span className="shrink-0 text-xs text-success">Saved</span>}</div>)}</div>{bulkFiles.length > 0 && <p className="text-xs text-muted-foreground">{bulkProgress} of {selectedProducts.length} product photos saved.</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2 border-t border-border pt-4"><Button type="button" variant="outline" disabled={busy} onClick={() => { setBulkOpen(false); setError(""); }}>Cancel</Button><Button type="button" disabled={busy || bulkFiles.length !== selectedProducts.length || !selectedProducts.length} onClick={() => void bulkUploadPhotos()}><Upload />{busy ? "Uploading…" : bulkSaved.length ? "Resume upload" : "Upload photos"}</Button></div></DialogContent></Dialog>
    <Dialog open={confirmation !== null} onOpenChange={open => { if (!open && !busy) setConfirmation(null); }}><DialogContent className="admin-content"><DialogHeader><DialogTitle>{deletedView ? "Permanently clear products?" : "Delete products?"}</DialogTitle><DialogDescription>{deletedView ? "This cannot be undone. " : "These products will move to Deleted. "}{confirmation?.all ? "All deleted products" : `${confirmation?.products.length ?? 0} selected product(s)`}. Existing holdings, investments and wallet balances remain unchanged.</DialogDescription></DialogHeader>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => setConfirmation(null)}>Cancel</Button><Button variant="destructive" disabled={busy} onClick={() => void confirmDeletion()}>{busy ? "Updating…" : deletedView ? "Permanently clear" : "Delete products"}</Button></div></DialogContent></Dialog>
    <Dialog open={editing !== null} onOpenChange={open => { if (!open && !busy) setEditing(null); }}><DialogContent className="admin-content w-[calc(100%-1.5rem)] max-h-[90dvh] overflow-y-auto rounded-lg sm:max-w-xl"><DialogHeader><DialogTitle>{existing ? "Edit investment product" : "Add investment product"}</DialogTitle><DialogDescription>{editing ? PRODUCT_LABELS[editing.category] : "Investment Products"}</DialogDescription></DialogHeader>{editing && <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2"><label className="space-y-1 text-sm font-medium">Name<Input required maxLength={100} value={editing.name} onChange={e => update("name", e.target.value)} /></label><label className="space-y-1 text-sm font-medium">Market symbol<Input required disabled={existing} maxLength={24} value={editing.sym} onChange={e => update("sym", e.target.value.toUpperCase())} placeholder={category === "forex" ? "USD/BRL" : category === "crypto" ? "AVAX/USDT" : "Ticker"} /></label></div>
      <label className="block space-y-1 text-sm font-medium">Category<select disabled={existing} value={editing.category} onChange={e => { const selected = PRODUCT_CATEGORIES.find(c => c === e.target.value); if (selected) update("category", selected); }} className="h-9 w-full rounded-md border border-input bg-background px-3">{PRODUCT_CATEGORIES.map(c => <option key={c} value={c}>{PRODUCT_LABELS[c]}</option>)}</select></label>
      <label className="block space-y-1 text-sm font-medium">Description<Textarea maxLength={500} value={editing.description} onChange={e => update("description", e.target.value)} /></label>
      <label className="block space-y-1 text-sm font-medium">{editing.category === "crypto" ? "CoinGecko coin ID" : editing.category === "forex" ? "Currency pair" : "Yahoo Finance ticker"}<Input required value={editing.sourceSymbol} onChange={e => update("sourceSymbol", e.target.value)} placeholder={editing.category === "crypto" ? "avalanche-2" : editing.category === "forex" ? "USD/BRL" : "Ticker, e.g. SPG or ZC=F"} disabled={editing.category === "forex" && existing} /></label>
      <div className="grid grid-cols-2 gap-4"><label className="space-y-1 text-sm font-medium">Decimal places<Input type="number" min={0} max={8} value={editing.digits} onChange={e => update("digits", Number(e.target.value))} /></label><label className="space-y-1 text-sm font-medium">Unit<Input maxLength={60} value={editing.unit} onChange={e => update("unit", e.target.value)} placeholder="per ounce" /></label></div>
      {(["photo", "logo"] as const).map(key => {
        return <div key={key} className="min-w-0 space-y-2"><label className="block space-y-1 text-sm font-medium">{key === "photo" ? "Product photo" : "Product logo"}<Input aria-label={key === "photo" ? "Product photo path" : "Product logo path"} value={editing[key]} onChange={e => update(key, e.target.value)} placeholder="Upload an image or enter /images/…" /></label><label className="inline-flex cursor-pointer items-center gap-2 text-sm text-primary"><Upload className="size-4" />Upload {key}<input aria-label={`Upload ${key}`} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className="sr-only" onChange={e => void photo(e.target.files?.[0], key)} /></label>{key === "photo" ? <ProductPhoto inst={productInstrument(editing)} className="aspect-[8/5] max-h-64 w-full rounded-md border border-border" /> : <div className="grid h-28 w-full place-items-center rounded-md border border-border bg-muted"><InstrumentIcon inst={productInstrument(editing)} size={80} /></div>}</div>;
      })}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2 border-t border-border pt-4"><Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" disabled={busy}><Save />{busy ? "Saving…" : "Save product"}</Button></div>
    </form>}</DialogContent></Dialog>
  </div>;
}