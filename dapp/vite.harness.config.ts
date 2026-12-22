import { defineConfig } from "vite";
export default defineConfig({
  build: { outDir: "../deck/_harness", emptyOutDir: true, target: "es2022", lib: { entry: "test/harness.ts", formats: ["es"], fileName: () => "harness.js" }, rollupOptions: { external: [/dapp\.js$/] } },
});
