import type { DocumentPage } from "../types/index.ts";
import { renderPageToCanvas } from "./pageRender.ts";

/** PDF ラスタ化倍率 — 編集解像度(150dpi)の半分で出力 */
export const PDF_EXPORT_SCALE = 0.5;

export function pdfExportPixelSize(pageWidth: number, pageHeight: number): {
  width: number;
  height: number;
} {
  return {
    width: Math.max(1, Math.round(pageWidth * PDF_EXPORT_SCALE)),
    height: Math.max(1, Math.round(pageHeight * PDF_EXPORT_SCALE)),
  };
}

/** キャンバス描画でページを1枚のラスタ画像に合成（Webフォントは Canvas API で描画） */
export async function renderPageToRaster(
  page: DocumentPage,
  layerCanvases: Map<string, HTMLCanvasElement>,
): Promise<HTMLCanvasElement> {
  await document.fonts.ready;
  const { width } = page.settings;
  const exportWidth = pdfExportPixelSize(width, page.settings.height).width;
  return await renderPageToCanvas(page, layerCanvases, {
    showPanels: true,
    maxWidth: exportWidth,
  });
}
