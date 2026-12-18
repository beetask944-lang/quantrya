import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/settings")({
  head: () => ({ meta: [
    { title: "Administrator Settings — Quantyra Trading" },
    { name: "description", content: "Manage Quantyra Trading platform settings and investment offerings." },
    { property: "og:title", content: "Administrator Settings — Quantyra Trading" },
    { property: "og:description", content: "Manage Quantyra Trading platform settings and investment offerings." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <Outlet />,
});
