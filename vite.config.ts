import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const file = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/** Offline only: replaces src/model-files.ts with the files themselves, as text inside the page. */
function modelInsidePage(): Plugin {
  const id = "\0model-files-offline";
  const text = async (path: string): Promise<string> => JSON.stringify((await readFile(file(path))).toString("base64"));
  return {
    name: "model-inside-page",
    enforce: "pre",
    resolveId: (source) => (source === "#model-files" ? id : undefined),
    async load(source) {
      if (source !== id) return;
      const model = await text("src/assets/mova.onnx");
      const runtime = await text("node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm");
      return `const decode = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0)).buffer;
        export const loadModelFiles = async () => ({ model: decode(${model}), runtime: decode(${runtime}) });`;
    },
  };
}

/** The runtime is handed over by model-files, so the worker must not carry a second copy. */
const noSecondRuntime = (): Plugin => ({
  name: "no-second-runtime",
  enforce: "pre",
  transform: (code, id) =>
    id.includes("onnxruntime-web")
      ? code.replace(/new URL\("ort-wasm-simd-threaded\.asyncify\.wasm",\s*import\.meta\.url\)/g, 'new URL("about:blank")')
      : undefined,
});

// Normal build: a small page that downloads the model when the camera turns on.
// Offline build: everything in one large file that opens with a double-click.
export default defineConfig(({ mode }) => {
  const offline = mode === "offline";
  return {
    base: "./",
    assetsInclude: ["**/*.bin", "**/*.onnx"],
    resolve: { alias: offline ? {} : { "#model-files": file("src/model-files.ts") } },
    optimizeDeps: { exclude: ["onnxruntime-web"] },
    // Classic workers: module workers are blocked in a page opened with a double-click.
    worker: { format: "iife" as const, plugins: () => [noSecondRuntime()] },
    build: { outDir: offline ? "dist-offline" : "dist", assetsInlineLimit: offline ? Number.MAX_SAFE_INTEGER : 800_000 },
    plugins: offline ? [modelInsidePage(), viteSingleFile()] : [],
  };
});
