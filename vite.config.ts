import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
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
  plugins: [
    tailwindcss(),
    tsconfigPaths(),
    tanstackStart({ server: { entry: "server" } }),
    viteReact(),
    nitro({
      preset: "vercel",
      externals: {
        inline: ["@supabase/supabase-js", "@supabase/functions-js", "tslib"],
      },
      noExternals: ["@supabase/supabase-js", "@supabase/functions-js", "tslib"],
    }),
    assetCompression(),
  ],
  ssr: {
    noExternal: ["@supabase/supabase-js", "@supabase/functions-js", "tslib"],
  },
  resolve: {
    alias: [
      {
        find: /^tslib$/,
        replacement: fileURLToPath(new URL("./node_modules/tslib/tslib.es6.mjs", import.meta.url)),
      },
    ],
  },
  build: {
    minify: "esbuild",
    cssMinify: "esbuild",
    cssCodeSplit: true,
    modulePreload: { polyfill: false },
    sourcemap: false,
    target: "es2022",
    chunkSizeWarningLimit: 1000,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/lucide-react")) return "vendor-icons";
          if (id.includes("node_modules/recharts") || id.includes("node_modules/d3")) return "vendor-charts";
          if (id.includes("node_modules/@supabase")) return "vendor-supabase";
          if (id.includes("node_modules/@tanstack/react-router")) return "vendor-router";
          if (id.includes("node_modules/@tanstack/react-query")) return "vendor-query";
          if (id.includes("node_modules/@tanstack")) return "vendor-tanstack";
          if (id.includes("node_modules/react-dom") || id.includes("node_modules/react/")) return "vendor-react";
          if (id.includes("node_modules")) return "vendor-other";
        },
      },
    },
  },
});
