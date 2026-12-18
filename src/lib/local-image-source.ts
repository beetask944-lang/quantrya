export function localImageSource(value?: string | null) {
  if (!value) return undefined;
  if (value.startsWith("data:image/")) return value;
  if (/^\/(?:images|assets)\/[a-z0-9/_-]+\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(value))
    return value;
  return undefined;
}
