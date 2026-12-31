import modelUrl from "./assets/mova.onnx?url";
import runtimeUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";

async function download(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.arrayBuffer();
}

export const loadModelFiles = async (): Promise<{ model: ArrayBuffer; runtime: ArrayBuffer }> => {
  const [model, runtime] = await Promise.all([download(modelUrl), download(runtimeUrl)]);
  return { model, runtime };
};
