import { preloadTextFonts } from "../core/textFonts.ts";
import type { DocumentPage } from "../types/index.ts";
import { preloadPagesBitmaps, renderPageToCanvas } from "./pageRender.ts";

export async function copyPageImageToClipboard(
  page: DocumentPage,
  layerCanvases: Map<string, HTMLCanvasElement>,
): Promise<void> {
  await preloadTextFonts();
  await preloadPagesBitmaps([page]);

  const canvas = await renderPageToCanvas(page, layerCanvases, { showPanels: true });
  const blob = await canvasToPngBlob(canvas);

  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
    throw new Error("Clipboard API unavailable");
  }
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Failed to encode image"))),
      "image/png",
    );
  });
}
