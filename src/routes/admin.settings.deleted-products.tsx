import { createFileRoute } from "@tanstack/react-router";
import { AdminProductsPage } from "@/components/AdminProductsPage";
export const Route = createFileRoute("/admin/settings/deleted-products")({
  head: () => ({ meta: [
    { title: "Deleted Products — Quantyra Admin" },
    { name: "description", content: "Manage and permanently clear deleted Quantyra investment products." },
    { property: "og:title", content: "Deleted Products — Quantyra Admin" },
    { property: "og:description", content: "Selected and bulk clearing of deleted investment products." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: DeletedProductsPage,
});
function DeletedProductsPage() { return <AdminProductsPage deletedView />; }
