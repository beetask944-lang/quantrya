import { z } from "zod";

export const PRODUCT_CATEGORIES = ["forex", "crypto", "commodities", "stocks", "agriculture", "real-estate"] as const;
export const PRODUCT_LABELS = { forex: "Forex", crypto: "Crypto", commodities: "Commodities", stocks: "Stocks", agriculture: "Agriculture", "real-estate": "Real Estate" };
export const productSchema = z.object({
  sym: z.string().trim().min(1).max(24).regex(/^[A-Z0-9./^-]+$/, "Use an uppercase market symbol."),
  name: z.string().trim().min(1).max(100),
  category: z.enum(PRODUCT_CATEGORIES),
  description: z.string().trim().max(500).default(""),
  photo: z.string().max(2048).refine(v => !v || /^https:\/\//.test(v) || /^\/__l5e\/assets-v1\//.test(v) || /^storage:[a-z0-9/-]+\.(png|jpg|webp)$/.test(v), "Use a secure image URL."),
  logo: z.string().max(2048).refine(v => !v || /^https:\/\//.test(v) || /^\/__l5e\/assets-v1\//.test(v) || /^storage:[a-z0-9/-]+\.(png|jpg|webp)$/.test(v), "Use a secure image URL."),
  sourceSymbol: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9=./^_-]+$/, "Enter a valid quote symbol."),
  digits: z.number().int().min(0).max(8),
  unit: z.string().trim().max(60).default(""),
  status: z.enum(["active", "deleted", "cleared"]).default("active"),
  deletedAt: z.string().optional(),
}).superRefine((product, ctx) => {
  if (product.category === "forex" && (!/^[A-Z]{3}\/[A-Z]{3}$/.test(product.sym) || product.sourceSymbol !== product.sym)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Forex products must use a currency pair with the same quote symbol." });
});
export type InvestmentProduct = z.infer<typeof productSchema>;

export function productAssetClass(category: InvestmentProduct["category"]) {
  return category === "agriculture" ? "commodities" : category === "real-estate" ? "stocks" : category;
}
export function activeProducts<T extends { status?: string }>(products: T[]): T[] {
  return products.filter(p => p.status !== "deleted" && p.status !== "cleared");
}
export function deletedProducts<T extends { status?: string }>(products: T[]): T[] {
  return products.filter(p => p.status === "deleted");
}
