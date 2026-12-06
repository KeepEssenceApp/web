import { defineConfig } from "vitest/config";
import preact from "@preact/preset-vite";
import type { Plugin } from "vite";
import { versionJson } from "./dev/version-json";

// In dev the app and the API share one origin through this proxy, as they do in production.
const core = process.env.CORE_URL ?? "http://127.0.0.1:8801";
// Patterns, not prefixes: a plain "/c" would also swallow the app's own /calendar.
const proxy = Object.fromEntries(
  ["^/(v1|oauth|\\.well-known|c)/", "^/mcp$"].map((p) => [p, { target: core, changeOrigin: false }]),
);

/** Every build says which release it is, in dist/version.json. */
const versionFile: Plugin = {
  name: "ke-version-json",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: versionJson(process.env) });
  },
};

export default defineConfig({
  plugins: [preact(), versionFile],
  server: { port: 8792, strictPort: true, host: "127.0.0.1", proxy },
  build: { target: "es2022", sourcemap: false, rollupOptions: { input: { index: "index.html", save: "save.html" } } },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
