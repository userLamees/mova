import * as ort from "onnxruntime-web/webgpu";
import { DETECTION, GESTURES } from "./config";
import type { Detection } from "./gestures";

export type Engine = "gpu" | "cpu";
export type ToWorker = { type: "load"; model: ArrayBuffer; runtime: ArrayBuffer; allowGpu: boolean } | { type: "look"; frame: ImageBitmap; left: number; top: number };
export type FromWorker =
  | { type: "ready"; engine: Engine }
  | { type: "failed"; reason: string }
  | { type: "seen"; detection: Detection | null };

const S = DETECTION.size;
const SLOW_GPU_MS = 700;
const CLASS_COUNT = Object.keys(GESTURES).length;

const canvas = new OffscreenCanvas(S, S);
const context = canvas.getContext("2d", { willReadFrequently: true })!;
const input = new Float32Array(3 * S * S);
let session: ort.InferenceSession | null = null;

const reply = (message: FromWorker): void => self.postMessage(message);

/** The frame is already the square part. `left`, `top` and its size place the result back in the full picture. */
async function look(frame: ImageBitmap, left: number, top: number): Promise<void> {
  const scale = S / frame.width;
  context.drawImage(frame, 0, 0, S, S);
  frame.close();

  const { data } = context.getImageData(0, 0, S, S);
  const area = S * S;
  for (let i = 0; i < area; i++) {
    input[i] = data[i * 4]! / 255;
    input[i + area] = data[i * 4 + 1]! / 255;
    input[i + area * 2] = data[i * 4 + 2]! / 255;
  }

  const results = await session!.run({ images: new ort.Tensor("float32", input, [1, 3, S, S]) });
  const output = results.output0!;
  const values = output.data as Float32Array;
  const count = output.dims[2]!;

  // Each column is one candidate: x, y, width, height, one score per class, angle.
  // One presenter means one hand, so only the most certain candidate matters.
  let best = -1;
  let classId = -1;
  let confidence: number = DETECTION.confidence;
  for (let c = 0; c < CLASS_COUNT; c++) {
    const row = (4 + c) * count;
    for (let i = 0; i < count; i++) {
      if (values[row + i]! >= confidence) {
        confidence = values[row + i]!;
        best = i;
        classId = c;
      }
    }
  }
  const at = (row: number): number => values[row * count + best]!;
  const detection: Detection | null = best < 0 ? null : {
    classId, confidence,
    x: left + at(0) / scale, y: top + at(1) / scale,
    width: at(2) / scale, height: at(3) / scale,
    angle: at(4 + CLASS_COUNT),
  };
  output.dispose();
  reply({ type: "seen", detection });
}

async function practice(): Promise<void> {
  const output = await session!.run({ images: new ort.Tensor("float32", input, [1, 3, S, S]) });
  output.output0!.dispose();
}

/** The graphics chip is many times faster. Without one, the processor does the same work. */
async function start(model: Uint8Array, allowGpu: boolean): Promise<Engine> {
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<object | null> } }).gpu;
  const engines: Engine[] = allowGpu && (await gpu?.requestAdapter().catch(() => null)) ? ["gpu", "cpu"] : ["cpu"];
  for (const engine of engines) {
    try {
      session = await ort.InferenceSession.create(model, { executionProviders: [engine === "gpu" ? "webgpu" : "wasm"] });
      // The first run is slow. Do it now rather than during the talk, then time a normal one.
      await practice();
      const before = performance.now();
      await practice();
      // Some computers only imitate a graphics chip, which is slower than the processor.
      if (engine === "gpu" && performance.now() - before > SLOW_GPU_MS) throw new Error("too slow");
      return engine;
    } catch (error) {
      if (engine === engines.at(-1)) throw error;
      console.warn("The graphics chip can't run the model, using the processor:", error);
    }
  }
  throw new Error("No engine");
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if (data.type === "load") {
      ort.env.wasm.numThreads = 1; // more threads need special server headers that GitHub Pages can't send
      ort.env.wasm.wasmBinary = data.runtime;
      const engine = await start(new Uint8Array(data.model), data.allowGpu);
      reply({ type: "ready", engine });
    } else {
      await look(data.frame, data.left, data.top);
    }
  } catch (error) {
    reply({ type: "failed", reason: String(error) });
  }
};
