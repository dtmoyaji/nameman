import { jsPDF } from "jspdf";
import { LayerCanvasManager } from "../canvas/LayerCanvasManager.ts";
import { preloadTextFonts } from "../core/textFonts.ts";
import type { PageDocument } from "../types/index.ts";
import { renderPageToRaster, pdfExportPixelSize } from "./pageCompositor.ts";
import { preloadDocumentBitmaps } from "./pageRender.ts";

export async function exportDocumentToPdf(
  doc: PageDocument,
  onProgress?: (current: number, total: number) => void,
): Promise<void> {
  const total = doc.pages.length;
  await preloadTextFonts();
  await preloadDocumentBitmaps(doc);

  const layerManager = new LayerCanvasManager();
  let pdf: jsPDF | null = null;

  for (let i = 0; i < doc.pages.length; i++) {
    onProgress?.(i + 1, total);
    const page = doc.pages[i]!;
    layerManager.sync(page, null, null);
    const canvas = await renderPageToRaster(page, layerManager.getMap());
    const { width, height } = pdfExportPixelSize(page.settings.width, page.settings.height);
    const imgData = canvas.toDataURL("image/png");

    if (!pdf) {
      pdf = new jsPDF({
        unit: "px",
        format: [width, height],
        orientation: width > height ? "landscape" : "portrait",
        compress: true,
      });
    } else {
      pdf.addPage([width, height], width > height ? "landscape" : "portrait");
    }
    pdf.addImage(imgData, "PNG", 0, 0, width, height, undefined, "FAST");
  }

  if (pdf) {
    pdf.setDisplayMode("fullheight");
    pdf.save(`${doc.name}.pdf`);
  }
}
