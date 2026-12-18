import { createFileRoute } from "@tanstack/react-router";
import { productImagePath } from "@/lib/product-image-access";

export const Route = createFileRoute("/api/public/product-image")({
  server: { handlers: { GET: async ({ request }) => {
    const path = new URL(request.url).searchParams.get("path") ?? "";
    if (!productImagePath(`storage:${path}`)) return new Response("Not found", { status: 404 });
    const { readProducts, productDb } = await import("@/lib/products.server");
    // Public access is restricted to published catalog media, never arbitrary private uploads.
    const products = await readProducts();
    if (!products.some(product => product.status !== "cleared" &&
      (product.photo === `storage:${path}` || product.logo === `storage:${path}`))) {
      return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    const db = await productDb();
    const { data, error } = await db.storage.from("investment-products").download(path);
    if (error || !data) return new Response("Image unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
    return new Response(data, { headers: {
      "Content-Type": data.type || "application/octet-stream",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    } });
  } } },
});