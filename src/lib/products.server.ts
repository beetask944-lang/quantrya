import { productSchema, type InvestmentProduct } from "./product-catalog";
import { savedProductImageUrl } from "./product-image-access";

export async function productDb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function requireProductAdmin(token: string) {
  const db = await productDb();
  const { data: session } = await db.from("platform_sessions").select("email,role").eq("token", token).maybeSingle();
  if (!session || session.role !== "admin") throw new Error("Not authorised.");
  const { data: account } = await db.from("platform_accounts").select("role,status").eq("email", session.email).maybeSingle();
  if (!account || account.role !== "admin" || account.status !== "active") throw new Error("Not authorised.");
  return db;
}

export async function readProducts(): Promise<InvestmentProduct[]> {
  const db = await productDb();
  const { data, error } = await db.from("platform_settings").select("value").like("key", "investment-product:%").order("key").limit(1000);
  if (error) throw new Error("Unable to load investment products.");
  return (data ?? []).flatMap(row => {
    const parsed = productSchema.safeParse(row.value);
    return parsed.success ? [parsed.data] : [];
  });
}

export async function resolveProductImage(value: string, draft = false) {
  if (!value.startsWith("storage:")) return savedProductImageUrl(value);
  if (!draft) return savedProductImageUrl(value);
  const db = await productDb();
  const { data } = await db.storage.from("investment-products").createSignedUrl(value.slice(8), 3600);
  if (!data) return "";
  // Server's storage host can be private in previews; use the browser-accessible host.
  const browserHost = import.meta.env.VITE_SUPABASE_URL;
  if (!browserHost) return data.signedUrl;
  const url = new URL(data.signedUrl);
  return `${browserHost}${url.pathname}${url.search}`;
}