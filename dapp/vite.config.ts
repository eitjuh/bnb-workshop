import { defineConfig } from "vite";

// Builds the dApp as an ES module the deck loads: deck/dapp/dapp.js (+ the SDK's worker and wasm).
export default defineConfig({
  build: {
    outDir: "../deck/dapp",
    emptyOutDir: true,
    target: "es2022",
    lib: { entry: "src/main.ts", formats: ["es"], fileName: () => "dapp.js" },
  },
  worker: { format: "es" },
});
