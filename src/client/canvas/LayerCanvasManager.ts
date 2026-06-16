import type { DocumentPage, Panel } from "../types/index.ts";
import { layerCanvasKey, objectPixelSize } from "../types/index.ts";
import { loadBitmapObject, renderObject } from "./ObjectRenderer.ts";
import { isBitmapObjectData } from "../types/index.ts";

export class LayerCanvasManager {
  private canvases = new Map<string, HTMLCanvasElement>();
  private onBitmapLoad: (() => void) | null = null;

  setOnBitmapLoad(fn: () => void): void {
    this.onBitmapLoad = fn;
  }

  sync(page: DocumentPage, _selectedPanelId: string | null, _activeLayerId: string | null): void {
    const activeKeys = new Set<string>();

    for (const panel of page.panels) {
      for (const layer of panel.layers) {
        const key = layerCanvasKey(panel.id, layer.id);
        activeKeys.add(key);

        const { width, height } = objectPixelSize(layer.object.transform, panel, page.settings);
        let canvas = this.canvases.get(key);
        if (!canvas) {
          canvas = document.createElement("canvas");
          this.canvases.set(key, canvas);
        }

        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }

        const ctx = canvas.getContext("2d")!;

        if (isBitmapObjectData(layer.object.data) && layer.object.data.bitmap) {
          loadBitmapObject(layer.object.data, () => {
            renderObject(ctx, layer, canvas!.width, canvas!.height);
            this.onBitmapLoad?.();
          });
        } else {
          renderObject(ctx, layer, width, height);
        }
      }
    }

    for (const key of this.canvases.keys()) {
      if (!activeKeys.has(key)) this.canvases.delete(key);
    }
  }

  getMap(): Map<string, HTMLCanvasElement> {
    return this.canvases;
  }

  getCanvas(panelId: string, layerId: string): HTMLCanvasElement | undefined {
    return this.canvases.get(layerCanvasKey(panelId, layerId));
  }

  rerenderLayer(page: DocumentPage, panel: Panel, layerId: string): void {
    const layer = panel.layers.find((l) => l.id === layerId);
    if (!layer) return;
    const canvas = this.canvases.get(layerCanvasKey(panel.id, layerId));
    if (!canvas) return;
    const { width, height } = objectPixelSize(layer.object.transform, panel, page.settings);
    renderObject(canvas.getContext("2d")!, layer, width, height);
  }

  clearHandDraw(panelId: string, layerId: string, panel: Panel, page: DocumentPage): void {
    const layer = panel.layers.find((l) => l.id === layerId);
    if (!layer || !isBitmapObjectData(layer.object.data)) return;
    layer.object.data.bitmap = null;
    const canvas = this.canvases.get(layerCanvasKey(panelId, layerId));
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const { width, height } = objectPixelSize(layer.object.transform, panel, page.settings);
    renderObject(ctx, layer, width, height);
  }
}

export function getPanelLayers(
  panel: Panel,
  canvases: Map<string, HTMLCanvasElement>,
): { layer: Panel["layers"][number]; canvas: HTMLCanvasElement }[] {
  return panel.layers
    .map((layer) => {
      const canvas = canvases.get(layerCanvasKey(panel.id, layer.id));
      return canvas ? { layer, canvas } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}
