import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BENEFITS } from "@/lib/benefits";
import { ImageWithFallback } from "@/components/ImageWithFallback";

export function BenefitsSlideshow() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const total = BENEFITS.length;

  const go = useCallback((n: number) => setIndex(((n % total) + total) % total), [total]);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % total), 5000);
    return () => clearInterval(id);
  }, [paused, total]);

  return (
    <div
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="overflow-hidden rounded-2xl bg-transparent">
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {BENEFITS.map((b) => (
            <Link
              key={b.slug}
              to="/benefits/$slug"
              params={{ slug: b.slug }}
              className="group w-full shrink-0"
              aria-label={`Open ${b.title}`}
            >
              <div className="rounded-xl overflow-hidden">
                <ImageWithFallback
                  src={b.img}
                  alt={b.alt}
                  className="block w-full h-auto max-h-[70vh] object-contain transition-transform duration-500 group-hover:scale-[1.01]"
                  loading="lazy"
                  fallback={<div className="grid min-h-48 place-items-center bg-muted px-6 text-center text-sm font-semibold text-muted-foreground">{b.title}</div>}
                />
              </div>
            </Link>
          ))}

        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {BENEFITS.map((b, i) => (
          <button
            key={b.slug}
            type="button"
            onClick={() => go(i)}
            aria-label={`Go to ${b.title}`}
            aria-current={i === index}
            className={`h-2 rounded-full transition-all ${i === index ? "w-8 bg-primary" : "w-2 bg-border hover:bg-primary/40"}`}
          />
        ))}
      </div>
    </div>
  );
}
