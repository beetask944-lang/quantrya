import { Link } from "@tanstack/react-router";
import { ImageWithFallback } from "@/components/ImageWithFallback";

export function QuantyraMark({ className = "" }: { className?: string }) {
  return (
    <ImageWithFallback
      src="/images/quantyra-logo.png"
      alt=""
      aria-hidden="true"
      className={className}
      fallback={<span aria-hidden="true" className={`grid place-items-center rounded-xl bg-primary font-extrabold text-primary-foreground ${className}`}>Q</span>}
    />
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link to="/" translate="no" className={`flex items-center gap-2 ${className}`}>
      <QuantyraMark className="h-8 w-8 shrink-0 object-contain" />
      <span className="text-2xl font-extrabold tracking-tight">
        <span className="text-primary">Quantyra</span>
        <span className="text-foreground"> Trader</span>
      </span>
      <span className="hidden sm:inline-flex items-center gap-1 font-dm text-[10px] font-medium text-muted-foreground uppercase tracking-wider border-l border-border pl-2">
        Powered by <span className="text-muted-foreground">MetaTrader</span>
      </span>
    </Link>
  );
}
