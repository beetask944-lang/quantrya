import type { Instrument } from "@/lib/markets";
import { productCategoryPhoto, productImageFallback, productPhoto } from "@/lib/product-images";
import { InstrumentIcon } from "@/components/InstrumentIcon";
import { ImageWithFallback } from "@/components/ImageWithFallback";

/** The same uncropped local default and upload in catalog rows and market cards. */
export function ProductPhoto({ inst, className = "" }: { inst: Instrument; className?: string }) {
  const source = productPhoto(inst);
  const fallbackSource = productImageFallback(inst);
  const categorySource = productCategoryPhoto(inst);
  const hasAdminPhoto = Boolean(inst.photo?.trim() && source !== fallbackSource);
  const displaySource = hasAdminPhoto ? source : categorySource ?? source;
  const displayFallback = hasAdminPhoto ? categorySource ?? fallbackSource : fallbackSource;
  const useBackdrop = Boolean(categorySource || hasAdminPhoto);
  return <div className={`relative grid min-w-0 place-items-center overflow-hidden bg-muted ${className}`}>
    {useBackdrop && <ImageWithFallback
      src={displaySource}
      fallbackSrc={displayFallback}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      width={800}
      height={500}
      className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-xl"
    />}
    {useBackdrop && <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-br from-background/10 via-transparent to-background/30" />}
    <ImageWithFallback
      src={displaySource}
      fallbackSrc={displayFallback}
      fallback={<div className="flex max-w-full items-center gap-2 p-2"><InstrumentIcon inst={inst} size={32} /><span className="min-w-0 break-words text-xs font-semibold">{inst.sym}</span></div>}
      alt={`${inst.name} photo`}
      loading="lazy"
      decoding="async"
      width={800}
      height={500}
      className="relative z-10 block h-full min-h-0 w-full min-w-0 object-contain p-2 sm:p-3"
    />
  </div>;
}