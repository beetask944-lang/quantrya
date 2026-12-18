import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";
import { useState } from "react";
import { ArrowRight, ShieldCheck, Wallet, ChevronDown } from "lucide-react";
import { HeroLiveFeed } from "@/components/HeroLiveFeed";
import { BenefitsSlideshow } from "@/components/BenefitsSlideshow";


export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Quantyra trading — A Platform with Global Markets" },
      { name: "description", content: "Trade Forex, Crypto, Commodities, Indices, and more with speed, security, and powerful trading tools." },
      { property: "og:title", content: "Quantyra trading — A Platform with Global Markets" },
      { property: "og:description", content: "Trade Forex, Crypto, Commodities, Indices, and more with speed, security, and powerful trading tools." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const faqs = [
  { q: "What is Quantyra trading?", a: "Quantyra trading is a global multi-asset trading platform that connects individuals and businesses to Forex, Crypto, Commodities, Indices, and Stocks. Powered by MetaTrader (MT5) infrastructure, it delivers fast execution, advanced charting, and secure funding via crypto or bank transfer — all from your phone or desktop." },
  { q: "What are the benefits of Quantyra trading?", a: "You get direct access to global markets, MetaTrader-powered execution, secure wallet funding and withdrawals, real-time portfolio tracking, staking and mining options, AI bot trading, and an intuitive interface built for both beginners and experienced traders." },
  { q: "Which services are available?", a: "Trade Forex, Crypto, Commodities, Indices, and Stocks; manage your wallet with crypto or bank transfers; track open positions and P&L; earn through staking and cloud mining; run AI bot traders; and access statements, notifications, and community insights on demand." },
  { q: "How do I sign up?", a: "Click Start Trading, enter your name, username, phone number, and password, then fund your wallet. Registration is instant — no verification delay — so you can begin trading global markets right away." },
  { q: "How do I contact support?", a: "Email info@quantyra.com or reach our support line. Our team is available around the clock to assist traders across all global market sessions." },
];


function Landing() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />

      {/* Hero */}
      <section className="relative bg-hero overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 bg-no-repeat bg-center bg-cover opacity-90 dark:opacity-25"
          style={{ backgroundImage: "url(/images/world-map-bg.png)" }}
          aria-hidden
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-background/60 via-background/30 to-background" aria-hidden />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid lg:grid-cols-2 gap-10 items-center">

          <div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.05]">
              A Platform with <span className="text-primary">Global Markets</span>
            </h1>
            <p className="mt-6 text-lg text-muted-foreground max-w-xl">
              Trade Forex, Crypto, Commodities, Indices, and more with speed, security, and powerful trading tools.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register" className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-6 py-3 font-semibold hover:opacity-90">
                Start trading <ArrowRight className="size-4" />
              </Link>
              <Link to="/login" className="inline-flex items-center gap-2 rounded-md border-2 border-primary text-primary px-6 py-3 font-semibold hover:bg-primary/5">
                Sign In
              </Link>
            </div>
            <div className="mt-8 flex items-center gap-6 text-sm text-muted-foreground">
              <div className="flex items-center gap-2"><ShieldCheck className="size-4 text-primary" /> Bank-grade security</div>
              <div className="flex items-center gap-2"><Wallet className="size-4 text-primary" /> Quantyra wallet</div>
            </div>
          </div>
          <div className="relative">
            <div className="absolute -inset-4 bg-gradient-to-tr from-primary/20 via-primary/5 to-transparent rounded-3xl blur-2xl" aria-hidden />
            <div className="relative">
              <HeroLiveFeed />
            </div>
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section id="benefits" className="py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl sm:text-4xl font-bold text-center max-w-2xl mx-auto">
            Tools Built for Smarter Trading
          </h2>
          <p className="mt-4 text-center text-muted-foreground max-w-2xl mx-auto">
            Everything you need to access global markets, manage your trades, and stay in control—all from one powerful platform.
          </p>
          <div className="mt-12">
            <BenefitsSlideshow />
          </div>

        </div>
      </section>

      {/* CTA */}
      <section className="py-16 bg-primary text-primary-foreground">
        <div className="mx-auto max-w-4xl px-4 text-center">
          <h2 className="text-3xl sm:text-4xl font-bold">Ready to get started?</h2>
          <p className="mt-3 opacity-90">Sign up now and start investing with ease on Quantyra trading.</p>
          <Link to="/register" className="mt-6 inline-flex items-center gap-2 rounded-md bg-white text-primary px-6 py-3 font-semibold hover:opacity-90">
            Sign Up <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      {/* FAQ */}
      <section id="faqs" className="py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl sm:text-4xl font-bold text-center">Frequently Asked Questions</h2>
          <div className="mt-10 space-y-3">
            {faqs.map((f, i) => {
              const open = openFaq === i;
              return (
                <div key={f.q} className="rounded-lg border border-border bg-card">
                  <button onClick={() => setOpenFaq(open ? null : i)} className="w-full flex items-center justify-between gap-4 p-5 text-left">
                    <span className="font-semibold">{f.q}</span>
                    <ChevronDown className={`size-5 shrink-0 transition-transform ${open ? "rotate-180 text-primary" : "text-muted-foreground"}`} />
                  </button>
                  {open && <div className="px-5 pb-5 text-muted-foreground">{f.a}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
