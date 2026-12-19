// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { brotliCompressSync, gzipSync } from "node:zlib";
import type { Plugin } from "vite";

function assetCompression(): Plugin {
  return {
    name: "asset-compression",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      for (const [fileName, output] of Object.entries(bundle)) {
        if (!/\.(?:css|html|js|json|svg|txt|xml)$/i.test(fileName)) continue;
        const source = output.type === "chunk" ? output.code : output.source;
        const body = typeof source === "string" ? Buffer.from(source) : Buffer.from(source);
        if (body.length < 1024) continue;
        this.emitFile({ type: "asset", fileName: `${fileName}.gz`, source: gzipSync(body) });
        this.emitFile({ type: "asset", fileName: `${fileName}.br`, source: brotliCompressSync(body) });
      }
    },
  };
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    plugins: [assetCompression()],
    build: {
      minify: "esbuild",
      cssMinify: "esbuild",
      sourcemap: false,
      target: "es2022",
      reportCompressedSize: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules/lucide-react")) return "vendor-icons";
            if (id.includes("node_modules/recharts") || id.includes("node_modules/d3")) return "vendor-charts";
            if (id.includes("node_modules/@supabase")) return "vendor-supabase";
            if (id.includes("node_modules/@tanstack")) return "vendor-tanstack";
            if (id.includes("node_modules/react-dom") || id.includes("node_modules/react/")) return "vendor-react";
            if (id.includes("node_modules")) return "vendor-other";
          },
        },
      },
    },
  },
});
