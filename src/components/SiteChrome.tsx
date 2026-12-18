import { LanguageSelector } from "./LanguageSelector";
import { Link } from "@tanstack/react-router";
import { Logo } from "./Logo";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { openLiveChat } from "./LiveChatWidget";
import { SUPPORT_WHATSAPP_NUMBER, useAdminStore } from "@/lib/admin-store";


export function SiteHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 bg-background/80 backdrop-blur border-b border-border">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex h-16 items-center justify-between">
        <Logo />
        <nav className="hidden md:flex items-center gap-6 lg:gap-8 text-sm font-medium text-foreground/80">
          <LanguageSelector />
          <a href="#benefits" className="hover:text-primary">Benefits</a>
          <a href="#faqs" className="hover:text-primary">FAQs</a>
          <button type="button" onClick={openLiveChat} className="inline-flex items-center justify-center rounded-md border border-primary text-primary px-4 py-2 hover:bg-primary/5">Trader Support</button>
          <Link to="/login" className="inline-flex items-center justify-center rounded-md border border-primary text-primary px-4 py-2 hover:bg-primary/5">Sign In</Link>
          <Link to="/register" className="inline-flex items-center justify-center rounded-md bg-primary text-primary-foreground px-4 py-2 font-semibold hover:opacity-90">Sign Up</Link>
        </nav>
        <div className="flex md:hidden items-center gap-1"><LanguageSelector compact />
        <button className="md:hidden p-2" onClick={() => setOpen(!open)} aria-label="Toggle menu">
          {open ? <X className="size-6" /> : <Menu className="size-6" />}
        </button></div>
      </div>
      {open && (
        <div className="md:hidden border-t border-border bg-background px-4 py-3 space-y-2">
          <a href="#benefits" onClick={() => setOpen(false)} className="block py-2">Benefits</a>
          <a href="#faqs" onClick={() => setOpen(false)} className="block py-2">FAQs</a>
          <Link to="/login" onClick={() => setOpen(false)} className="block py-2 text-primary font-semibold">Sign In</Link>
          <Link to="/register" onClick={() => setOpen(false)} className="block py-2 bg-primary text-primary-foreground text-center rounded-md font-semibold">Sign Up</Link>
        </div>
      )}
    </header>
  );
}

export function SiteFooter() {
  const store = useAdminStore();
  const whatsappNumber = store.settings.support.whatsappNumber || SUPPORT_WHATSAPP_NUMBER;
  return (
    <footer id="support" className="border-t border-border bg-muted/40 mt-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 grid gap-8 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo />
          <p className="mt-4 text-sm text-muted-foreground max-w-sm">
            Access global markets with confidence — Forex, Crypto, Commodities, Indices, and Stocks, powered by MetaTrader (MT5).
          </p>
        </div>
        <div>
          <h4 className="font-semibold text-sm uppercase tracking-wider text-foreground/80">Product</h4>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li><a href="#benefits" className="hover:text-primary">Benefits</a></li>
            <li><a href="#faqs" className="hover:text-primary">FAQs</a></li>
            <li><Link to="/login" className="hover:text-primary">Sign In</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="font-semibold text-sm uppercase tracking-wider text-foreground/80">Support</h4>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            <li>{store.settings.supportEmail}</li>
            <li><a href={`https://wa.me/${whatsappNumber.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp support ${whatsappNumber}`} className="hover:text-primary">{whatsappNumber}</a></li>
            
          </ul>
        </div>
      </div>
      <div className="border-t border-border bg-primary text-primary-foreground py-5 text-center text-xs">
        © {new Date().getFullYear()} Quantyra trading. All rights reserved.
      </div>
    </footer>
  );
}
