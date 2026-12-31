import sampleDeckUrl from "./sample.pdf?inline";
import { MAX_THUMBNAILS } from "./config";
import { byId } from "./dom";
import { SlideDeck } from "./slides";

type UploadState = "empty" | "reading" | "ready" | "error";

const screen = byId("upload");
const dropzone = byId("dropzone");
const input = byId<HTMLInputElement>("file");
const errorText = byId("upload-error");
const bar = byId<HTMLProgressElement>("upload-progress");
const thumbnails = byId("thumbnails");

export function setUpUpload(onDeck: (deck: SlideDeck | null, name: string) => void): void {
  let deck: SlideDeck | null = null;
  let attempt = 0;

  const HINTS: Readonly<Record<UploadState, string>> = {
    empty: "Add a PDF to continue.",
    reading: "Opening your slides…",
    ready: "Your slides are ready.",
    error: "Add a PDF to continue.",
  };

  const setState = (state: UploadState, error = ""): void => {
    screen.dataset.state = state;
    errorText.textContent = error;
    byId("upload-hint").textContent = HINTS[state];
    byId("upload-lead").textContent =
      state === "ready" ? "Check that every slide looks right." : "Choose the PDF you want to present. It stays on this computer.";
  };

  const setDeck = (next: SlideDeck | null, name = ""): void => {
    deck?.close();
    deck = next;
    onDeck(next, name);
  };

  const clear = (): void => {
    attempt++;
    setDeck(null);
    thumbnails.replaceChildren();
    setState("empty");
  };

  const drawThumbnails = async (source: SlideDeck, id: number): Promise<void> => {
    thumbnails.replaceChildren();
    const shown = Math.min(source.count, MAX_THUMBNAILS);
    for (let page = 1; page <= shown; page++) {
      const canvas = await source.render(page, 320, 180);
      if (id !== attempt) return;
      canvas.removeAttribute("style");
      const item = document.createElement("li");
      item.append(canvas, String(page));
      thumbnails.append(item);
    }
    if (source.count > shown) {
      const more = document.createElement("li");
      more.className = "more";
      more.textContent = `${source.count - shown} more`;
      thumbnails.append(more);
    }
  };

  const load = async (file: File): Promise<void> => {
    const id = ++attempt;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setDeck(null);
      setState("error", `${file.name} isn't a PDF. Export your presentation as a PDF, then add it here.`);
      return;
    }
    byId("file-name").textContent = file.name;
    byId("file-details").textContent = formatSize(file.size);
    bar.value = 0;
    setState("reading");
    try {
      const data = await readFile(file, (fraction) => {
        if (id === attempt) bar.value = fraction;
      });
      const opened = await SlideDeck.open(data);
      if (id !== attempt) return opened.close();
      setDeck(opened, file.name);
      const slides = `${opened.count} ${opened.count === 1 ? "slide" : "slides"}`;
      byId("file-details").textContent = `${slides}, ${formatSize(file.size)}`;
      setState("ready");
      await drawThumbnails(opened, id);
    } catch (error) {
      if (id !== attempt) return;
      setDeck(null);
      const locked = error instanceof Error && error.name === "PasswordException";
      setState(
        "error",
        locked
          ? "This PDF has a password. Export it again without one."
          : "This PDF didn't open. Export your presentation again, then add the new file.",
      );
    }
  };

  input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.value = ""; // lets the same file be picked again after a re-export
    if (file) void load(file);
  });
  byId("replace-file").addEventListener("click", () => input.click());
  byId("remove-file").addEventListener("click", () => {
    clear();
    input.focus();
  });
  byId("use-sample").addEventListener("click", () => {
    const bytes = Uint8Array.from(atob(sampleDeckUrl.split(",")[1] ?? ""), (char) => char.charCodeAt(0));
    void load(new File([bytes], "Sample slides.pdf", { type: "application/pdf" }));
  });

  // Dropping works anywhere on the upload screen. Elsewhere, a stray file is ignored
  // instead of replacing the whole page.
  let depth = 0;
  const highlight = (): void => void dropzone.classList.toggle("is-over", depth > 0);
  window.addEventListener("dragenter", () => (depth++, highlight()));
  window.addEventListener("dragleave", () => ((depth = Math.max(0, depth - 1)), highlight()));
  window.addEventListener("dragover", (event) => event.preventDefault());
  window.addEventListener("drop", (event) => {
    event.preventDefault();
    depth = 0;
    highlight();
    const file = event.dataTransfer?.files[0];
    if (file && !screen.hidden) void load(file);
  });
}

function readFile(file: File, onProgress: (fraction: number) => void): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

function formatSize(bytes: number): string {
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}
