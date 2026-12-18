import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { productSchema } from "./product-catalog";
import { productDb, readProducts, requireProductAdmin, resolveProductImage } from "./products.server";

export const productRevisionFn = createServerFn({ method: "GET" }).handler(async () => {
  const db = await productDb();
  const { data, error } = await db.from("platform_settings").select("key,updated_at").like("key", "investment-product:%").order("key");
  if (error) throw new Error("Unable to check catalog updates.");
  return JSON.stringify(data);
});

export const listInvestmentProducts = createServerFn({ method: "GET" }).handler(async () => {
  const products = await readProducts();
  return Promise.all(products.map(async product => ({ ...product, photo: await resolveProductImage(product.photo), logo: await resolveProductImage(product.logo) })));
});

export const adminListProducts = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().uuid() }))
  .handler(async ({ data }) => {
    await requireProductAdmin(data.token);
    const products = await readProducts();
    return Promise.all(products.map(async product => ({ ...product,
      photoPreview: await resolveProductImage(product.photo),
      logoPreview: await resolveProductImage(product.logo),
    })));
  });

export const saveInvestmentProduct = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().uuid(), product: productSchema }))
  .handler(async ({ data }) => {
    const db = await requireProductAdmin(data.token);
    const { error } = await db.rpc("admin_product_catalog_action", { _token: data.token, _action: "save", _products: [data.product] });
    if (error) throw new Error("Unable to save investment product.");
    return { ok: true };
  });

export const uploadProductImage = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().uuid(), content: z.string().max(7_000_000), type: z.enum(["image/png", "image/jpeg", "image/webp"]) }))
  .handler(async ({ data }) => {
    const db = await requireProductAdmin(data.token);
    const bytes = Uint8Array.from(atob(data.content), c => c.charCodeAt(0));
    if (bytes.length > 5 * 1024 * 1024) throw new Error("Photos must be smaller than 5 MB.");
    const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const webp = new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
    if (!(data.type === "image/png" ? png : data.type === "image/jpeg" ? jpeg : webp)) throw new Error("Select a valid PNG, JPG or WebP image.");
    const extension = data.type === "image/png" ? "png" : data.type === "image/jpeg" ? "jpg" : "webp";
    const path = `products/${crypto.randomUUID()}.${extension}`;
    const { error } = await db.storage.from("investment-products").upload(path, bytes, { contentType: data.type });
    if (error) throw new Error("Unable to upload photo.");
    return { value: `storage:${path}`, preview: await resolveProductImage(`storage:${path}`, true) };
  });
export const deleteInvestmentProducts = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().uuid(), products: z.array(productSchema).min(1).max(500) }))
  .handler(async ({ data }) => {
    const db = await requireProductAdmin(data.token);
    const { error } = await db.rpc("admin_product_catalog_action", { _token: data.token, _action: "delete", _products: data.products });
    if (error) throw new Error("Unable to delete products.");
    return { ok: true };
  });
export const clearInvestmentProducts = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().uuid(), symbols: z.array(z.string().min(1).max(24)).max(500), all: z.boolean() }))
  .handler(async ({ data }) => {
    const db = await requireProductAdmin(data.token);
    const { error } = await db.rpc("admin_product_catalog_action", { _token: data.token, _action: data.all ? "clear-all" : "clear", _symbols: data.symbols });
    if (error) throw new Error("Only deleted products can be cleared.");
    return { ok: true };
  });
