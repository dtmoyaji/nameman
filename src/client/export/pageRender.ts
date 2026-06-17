import { CanvasRenderer } from "../canvas/CanvasRenderer.ts";
import { mirrorTextRegionForFlipX } from "../canvas/objectVisualTransform.ts";
import { objectTextRegion } from "../canvas/objectTextRegions.ts";
import { loadBitmapObject } from "../canvas/ObjectRenderer.ts";
import type { DocumentPage, PageDocument, Panel } from "../types/index.ts";
import {
  getLayerFontSize,
  isBitmapObjectData,
  isTextEditable,
  objectPixelSize,
} from "../types/index.ts";
import { preloadTextFonts } from "../core/textFonts.ts";
import { drawTextInRegion } from "./canvasText.ts";

export interface PageRenderOptions {
  showPanels?: boolean;
  /** 指定時はこの幅に合わせて縮小描画 */
  maxWidth?: number;
}

export function preloadDocumentBitmaps(doc: PageDocument): Promise<void> {
  return preloadPagesBitmaps(doc.pages);
}

export function preloadPagesBitmaps(pages: DocumentPage[]): Promise<void> {
  const loads: Promise<void>[] = [];
  for (const page of pages) {
    for (const panel of page.panels) {
      for (const layer of panel.layers) {
        const data = layer.object.data;
        if (isBitmapObjectData(data) && data.bitmap) {
          loads.push(
            new Promise((resolve) => {
              loadBitmapObject(data, resolve);
            }),
          );
        }
      }
    }
  }
  return Promise.all(loads).then(() => undefined);
}

export async function renderPageToCanvas(
  page: DocumentPage,
  layerCanvases: Map<string, HTMLCanvasElement>,
  options: PageRenderOptions = {},
): Promise<HTMLCanvasElement> {
  const { width, height } = page.settings;
  const showPanels = options.showPanels ?? true;
  const scale = options.maxWidth ? options.maxWidth / width : 1;
  const canvasW = Math.max(1, Math.round(width * scale));
  const canvasH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement("canvas");
  const renderer = new CanvasRenderer(canvas);
  renderer.prepareLogicalSize(canvasW, canvasH);
  renderer.render(
    page,
    { scale, offsetX: 0, offsetY: 0 },
    {
      showPanels,
      selectedPanelId: null,
      activeLayerId: null,
      layerCanvases,
    },
  );

  await preloadTextFonts();
  await drawPageText(canvas.getContext("2d")!, page, scale);
  return canvas;
}

async function drawPageText(
  ctx: CanvasRenderingContext2D,
  page: DocumentPage,
  scale: number,
): Promise<void> {
  const pageW = page.settings.width * scale;
  const pageH = page.settings.height * scale;

  for (const panel of page.panels) {
    for (const layer of panel.layers) {
      if (!layer.visible || !isTextEditable(layer)) continue;

      const panelPx = panelToPixel(panel, pageW, pageH);
      const t = layer.object.transform;
      const objX = panelPx.x + panelPx.w * t.x;
      const objY = panelPx.y + panelPx.h * t.y;
      const objW = panelPx.w * t.w;
      const objH = panelPx.h * t.h;

      const layerPx = objectPixelSize(t, panel, page.settings);
      const scaleX = objW / layerPx.width;
      const scaleY = objH / layerPx.height;
      const fullRegion = objectTextRegion(layer.object.templateId, layerPx.width, layerPx.height);
      if (!fullRegion) continue;

      const mirrored = mirrorTextRegionForFlipX(fullRegion, layerPx.width, t.flipX);
      const region = {
        x: objX + mirrored.x * scaleX,
        y: objY + mirrored.y * scaleY,
        w: mirrored.w * scaleX,
        h: mirrored.h * scaleY,
        fontWeight: mirrored.fontWeight,
      };

      const text = (layer.object.data as { text: string }).text;
      const fontSize = getLayerFontSize(layer) * scaleY;

      ctx.save();
      if (t.rotation !== 0) {
        const cx = objX + objW / 2;
        const cy = objY + objH / 2;
        ctx.translate(cx, cy);
        ctx.rotate((t.rotation * Math.PI) / 180);
        ctx.translate(-cx, -cy);
      }
      await drawTextInRegion(ctx, text, region, fontSize, page.settings.textWriting);
      ctx.restore();
    }
  }
}

function panelToPixel(panel: Panel, pageW: number, pageH: number) {
  return {
    x: panel.rect.x * pageW,
    y: panel.rect.y * pageH,
    w: panel.rect.w * pageW,
    h: panel.rect.h * pageH,
  };
}
