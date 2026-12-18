import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { SiteHeader, SiteFooter } from "@/components/SiteChrome";
import { BENEFITS, getBenefit } from "@/lib/benefits";
import { ImageWithFallback } from "@/components/ImageWithFallback";

export const Route = createFileRoute("/benefits/$slug")({
  loader: ({ params }) => {
    const benefit = getBenefit(params.slug);
    if (!benefit) throw notFound();
    return { benefit };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [
          { title: "Unavailable — Quantyra trading" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const { title, summary } = loaderData.benefit;
    const full = `${title} — Quantyra trading`;
    return {
      meta: [
        { title: full },
        { name: "description", content: summary },
        { property: "og:title", content: full },
        { property: "og:description", content: summary },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  notFoundComponent: BenefitNotFound,
  component: BenefitPage,
});

function BenefitNotFound() {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <main className="flex-1 mx-auto max-w-3xl px-4 py-24 text-center">
        <h1 className="text-3xl font-bold">Page not found</h1>
        <p className="mt-3 text-muted-foreground">That feature page doesn't exist.</p>
        <Link to="/" className="mt-6 inline-flex items-center gap-2 text-primary font-semibold">
          <ArrowLeft className="size-4" /> Back home
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}

function BenefitPage() {
  const { benefit } = Route.useLoaderData();
  const others = BENEFITS.filter((b) => b.slug !== benefit.slug);

  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />

      <main className="flex-1">
        <section className="bg-hero">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
            <Link to="/" hash="benefits" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary">
              <ArrowLeft className="size-4" /> Back to features
            </Link>
            <div className="mt-6 grid lg:grid-cols-2 gap-10 items-center">
              <div>
                <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-tight">{benefit.title}</h1>
                <p className="mt-5 text-lg text-muted-foreground">{benefit.summary}</p>
                <Link
                  to="/register"
                  className="mt-8 inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-6 py-3 font-semibold hover:opacity-90"
                >
                  Start trading <ArrowRight className="size-4" />
                </Link>
              </div>
              <div className="rounded-2xl overflow-hidden border border-border bg-card shadow-lg">
                <ImageWithFallback src={benefit.img} alt={benefit.alt} className="w-full h-auto object-cover" fallback={<div className="grid min-h-48 place-items-center bg-muted px-6 text-center text-sm font-semibold text-muted-foreground">{benefit.title}</div>} />
              </div>
            </div>
          </div>
        </section>

        <section className="py-16">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 grid md:grid-cols-2 gap-10">
            <div className="space-y-4">
              {benefit.body.map((p) => (
                <p key={p} className="text-muted-foreground text-lg">{p}</p>
              ))}
            </div>
            <ul className="space-y-3">
              {benefit.highlights.map((h) => (
                <li key={h} className="flex items-start gap-3">
                  <Check className="size-5 text-primary shrink-0 mt-0.5" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="pb-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-bold">Explore more</h2>
            <div className="mt-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {others.map((o) => (
                <Link
                  key={o.slug}
                  to="/benefits/$slug"
                  params={{ slug: o.slug }}
                  className="group rounded-xl border border-border bg-card overflow-hidden hover:shadow-lg transition-shadow"
                >
                  <ImageWithFallback src={o.img} alt={o.alt} className="w-full h-32 object-cover" loading="lazy" fallback={<div className="grid h-32 place-items-center bg-muted px-3 text-center text-xs font-semibold text-muted-foreground">{o.title}</div>} />
                  <div className="p-4">
                    <h3 className="font-semibold group-hover:text-primary">{o.title}</h3>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
