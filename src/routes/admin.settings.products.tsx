import { createFileRoute } from "@tanstack/react-router";
import { AdminProductsPage } from "@/components/AdminProductsPage";

export const Route = createFileRoute("/admin/settings/products")({
  head: () => ({ meta: [
    { title: "Investment Products — Quantyra Admin" },
    { name: "description", content: "Manage Quantyra investment products across forex, crypto, commodities, stocks, agriculture and real estate." },
    { property: "og:title", content: "Investment Products — Quantyra Admin" },
    { property: "og:description", content: "Create and update the Quantyra investment catalog." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: AdminProductsPage,
});

