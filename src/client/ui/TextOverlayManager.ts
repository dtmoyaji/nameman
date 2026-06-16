import type { CanvasRenderer, Viewport } from "../canvas/CanvasRenderer.ts";
import {
  mirrorTextRegionForFlipX,
  objectTextOverlayTransformStyle,
} from "../canvas/objectVisualTransform.ts";
import { objectTextRegion, type ObjectTextRegion } from "../canvas/objectTextRegions.ts";
import type { DocumentPage, Panel } from "../types/index.ts";
import {
  getLayerFontSize,
  isTextEditable,
  layerCanvasKey,
  objectPixelSize,
} from "../types/index.ts";
import { applyBubbleTextStyle } from "./bubbleTextStyle.ts";

export interface TextOverlayCallbacks {
  onTextChange: (panelId: string, layerId: string, text: string) => void;
  onTextEditRequest: (panelId: string, layerId: string, text: string) => void;
}

export class TextOverlayManager {
  private layerEl: HTMLDivElement;
  private items = new Map<
    string,
    { wrap: HTMLDivElement; region: HTMLDivElement; textarea: HTMLTextAreaElement }
  >();

  constructor(
    private container: HTMLElement,
    private callbacks: TextOverlayCallbacks,
  ) {
    this.layerEl = document.createElement("div");
    this.layerEl.className = "bubble-text-overlay-layer";
    this.container.appendChild(this.layerEl);
  }

  sync(page: DocumentPage, vp: Viewport, renderer: CanvasRenderer): void {
    const active = new Set<string>();

    for (const panel of page.panels) {
      for (const layer of panel.layers) {
        if (!layer.visible || !isTextEditable(layer)) continue;

        const key = layerCanvasKey(panel.id, layer.id);
        const layerPx = objectPixelSize(layer.object.transform, panel, page.settings);
        const fullRegion = objectTextRegion(layer.object.templateId, layerPx.width, layerPx.height);
        if (!fullRegion) continue;

        active.add(key);
        let item = this.items.get(key);
        if (!item) {
          item = this.createItem(panel.id, layer.id);
          this.items.set(key, item);
        }

        this.layoutItem(item, panel, layer, page, vp, renderer, fullRegion);
      }
    }

    for (const [key, item] of this.items) {
      if (!active.has(key)) {
        item.wrap.remove();
        this.items.delete(key);
      }
    }
  }

  private createItem(panelId: string, layerId: string): {
    wrap: HTMLDivElement;
    region: HTMLDivElement;
    textarea: HTMLTextAreaElement;
  } {
    const wrap = document.createElement("div");
    wrap.className = "bubble-text-overlay-item";

    const region = document.createElement("div");
    region.className = "bubble-text-region";

    const textarea = document.createElement("textarea");
    textarea.className = "bubble-text-area";
    textarea.spellcheck = false;
    textarea.rows = 1;
    textarea.dataset.panelId = panelId;
    textarea.dataset.layerId = layerId;

    textarea.addEventListener("input", () => {
      this.callbacks.onTextChange(panelId, layerId, textarea.value);
    });
    textarea.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      this.callbacks.onTextEditRequest(panelId, layerId, textarea.value);
    });
    textarea.addEventListener("pointerdown", (e) => e.stopPropagation());

    region.appendChild(textarea);
    wrap.appendChild(region);
    this.layerEl.appendChild(wrap);
    return { wrap, region, textarea };
  }

  private layoutItem(
    item: { wrap: HTMLDivElement; region: HTMLDivElement; textarea: HTMLTextAreaElement },
    panel: Panel,
    layer: Panel["layers"][number],
    page: DocumentPage,
    vp: Viewport,
    renderer: CanvasRenderer,
    region: ObjectTextRegion,
  ): void {
    const panelPx = renderer.panelToPixel(panel.rect, page, vp);
    const t = layer.object.transform;
    const objX = panelPx.x + panelPx.w * t.x;
    const objY = panelPx.y + panelPx.h * t.y;
    const objW = panelPx.w * t.w;
    const objH = panelPx.h * t.h;

    const layerPx = objectPixelSize(t, panel, page.settings);
    const scaleX = objW / layerPx.width;
    const scaleY = objH / layerPx.height;

    item.wrap.style.left = `${objX}px`;
    item.wrap.style.top = `${objY}px`;
    item.wrap.style.width = `${objW}px`;
    item.wrap.style.height = `${objH}px`;
    item.wrap.style.transformOrigin = "center center";
    item.wrap.style.transform = objectTextOverlayTransformStyle(t);

    const textRegion = mirrorTextRegionForFlipX(region, layerPx.width, t.flipX);
    const regionEl = item.region;
    regionEl.style.left = `${textRegion.x * scaleX}px`;
    regionEl.style.top = `${textRegion.y * scaleY}px`;
    regionEl.style.width = `${textRegion.w * scaleX}px`;
    regionEl.style.height = `${textRegion.h * scaleY}px`;

    const ta = item.textarea;
    ta.style.left = "";
    ta.style.top = "";
    ta.style.width = "";
    ta.style.height = "";

    const fontSize = getLayerFontSize(layer) * scaleY;
    const writing = page.settings.textWriting;
    applyBubbleTextStyle(ta, {
      fontSize,
      writing,
      fontWeight: region.fontWeight ?? 400,
    });

    ta.readOnly = layer.locked;
    if (document.activeElement !== ta) {
      ta.value = (layer.object.data as { text: string }).text;
    }
  }
}
