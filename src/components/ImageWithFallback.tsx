import { useState, type ImgHTMLAttributes, type ReactNode } from "react";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> & {
  src?: string | null;
  fallbackSrc?: string | null;
  fallback?: ReactNode;
};

function ImageWithFallbackState({ src, fallbackSrc, fallback, ...imageProps }: Props) {
  const [failedPrimary, setFailedPrimary] = useState(false);
  const [failedFallback, setFailedFallback] = useState(false);
  const primarySrc = src || fallbackSrc;
  const currentSrc = failedPrimary ? (failedFallback ? null : fallbackSrc) : primarySrc;

  if (!currentSrc) return <>{fallback ?? null}</>;

  return (
    <img
      {...imageProps}
      src={currentSrc}
      onError={() => {
        if (!failedPrimary) {
          setFailedPrimary(true);
          if (!fallbackSrc || fallbackSrc === primarySrc) setFailedFallback(true);
        } else {
          setFailedFallback(true);
        }
      }}
    />
  );
}

export function ImageWithFallback(props: Props) {
  return (
    <ImageWithFallbackState key={`${props.src ?? ""}|${props.fallbackSrc ?? ""}`} {...props} />
  );
}
