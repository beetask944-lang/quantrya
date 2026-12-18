/** Stable access to saved uploads; storage references never contain expiring tokens. */
export function productImagePath(value: string): string | null {
  const path = value.startsWith("storage:") ? value.slice(8) : null;
  return path && /^products\/[a-z0-9-]+\.(png|jpg|webp)$/.test(path) ? path : null;
}

function localProductImage(value: string): string {
  return /^\/images\/[a-z0-9/_-]+\.(?:avif|jpe?g|png|svg|webp)$/i.test(value) ? value : "";
}

export function savedProductImageUrl(value: string): string {
  const path = productImagePath(value);
  return path ? `/api/public/product-image?path=${encodeURIComponent(path)}` : localProductImage(value);
}