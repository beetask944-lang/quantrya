import type { ReactNode } from "react";
import { AssetLogo } from "@/components/InstrumentIcon";

export function EarnMetric({ label, value, detail, icon }: { label: string; value: string; detail?: string; icon?: ReactNode }) {
  return <div className="earn-metric">{icon && <span className="earn-metric-icon">{icon}</span>}<div className="min-w-0"><p className="text-[10px] text-muted-foreground">{label}</p><p className="mt-2 break-words text-xl font-bold tabular-nums">{value}</p>{detail && <p className="mt-1 text-[10px] text-muted-foreground">{detail}</p>}</div></div>;
}
export function EarnAsset({ asset, subtitle }: { asset: string; subtitle?: string }) {
  return <div className="flex min-w-0 items-center gap-2"><AssetLogo code={asset} size={30} /><div className="min-w-0"><p className="text-sm font-semibold">{asset}</p>{subtitle && <p className="mt-0.5 text-[10px] text-muted-foreground">{subtitle}</p>}</div></div>;
}
export function EarnEmpty({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return <div className="flex min-h-36 flex-col items-center justify-center text-center"><span className="mb-3 text-primary">{icon}</span><p className="text-sm font-semibold">{title}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></div>;
}