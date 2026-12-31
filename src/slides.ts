import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import PdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?worker&inline";

pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();

const CACHE_SIZE = 6;

/** Holds one PDF, remembers the current page and turns pages into canvases. */
export class SlideDeck {
  private readonly cache = new Map<string, Promise<HTMLCanvasElement>>();
  private current = 1;

  private constructor(private readonly pdf: PDFDocumentProxy) {}

  static async open(data: ArrayBuffer): Promise<SlideDeck> {
    return new SlideDeck(await pdfjs.getDocument({ data }).promise);
  }

  get page(): number {
    return this.current;
  }

  get count(): number {
    return this.pdf.numPages;
  }

  /** Returns true when the page actually changed. */
  goTo(page: number): boolean {
    const target = Math.min(Math.max(page, 1), this.count);
    if (target === this.current) return false;
    this.current = target;
    return true;
  }

  /** Draws a page as large as fits in the box, sharp on Retina screens. */
  async render(page: number, boxWidth: number, boxHeight: number): Promise<HTMLCanvasElement> {
    const pdfPage = await this.pdf.getPage(page);
    const natural = pdfPage.getViewport({ scale: 1 });
    const fit = Math.min(boxWidth / natural.width, boxHeight / natural.height);
    const viewport = pdfPage.getViewport({ scale: fit * window.devicePixelRatio });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = `${natural.width * fit}px`;
    canvas.style.height = `${natural.height * fit}px`;
    await pdfPage.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
    return canvas;
  }

  /** Same as render, but keeps recent pages so moving between slides is instant. */
  renderCached(page: number, boxWidth: number, boxHeight: number): Promise<HTMLCanvasElement> {
    const key = `${page}@${boxWidth}x${boxHeight}@${window.devicePixelRatio}`;
    const cached = this.cache.get(key);
    if (cached) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      return cached;
    }
    const pending = this.render(page, boxWidth, boxHeight);
    this.cache.set(key, pending);
    pending.catch(() => this.cache.delete(key));
    for (const oldest of this.cache.keys()) {
      if (this.cache.size <= CACHE_SIZE) break;
      this.cache.delete(oldest);
    }
    return pending;
  }

  close(): void {
    this.cache.clear();
    void this.pdf.destroy();
  }
}
