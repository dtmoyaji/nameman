import { preloadTextFonts } from "../core/textFonts.ts";
import { LayerCanvasManager } from "../canvas/LayerCanvasManager.ts";
import { renderPageToCanvas, preloadPagesBitmaps } from "../export/pageRender.ts";
import type { DocumentPage } from "../types/index.ts";

const THUMB_WIDTH = 56;
const DEBOUNCE_MS = 300;

export class PageThumbnailManager {
  private cache = new Map<string, string>();
  private layerManager = new LayerCanvasManager();
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;

  getCached(pageId: string): string | undefined {
    return this.cache.get(pageId);
  }

  scheduleUpdate(
    pages: DocumentPage[],
    currentPageId: string,
    currentLayerMap: Map<string, HTMLCanvasElement>,
    onPageThumbnail: (pageId: string, dataUrl: string) => void,
  ): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      void this.updateAll(pages, currentPageId, currentLayerMap, onPageThumbnail);
    }, DEBOUNCE_MS);
  }

  private async updateAll(
    pages: DocumentPage[],
    currentPageId: string,
    currentLayerMap: Map<string, HTMLCanvasElement>,
    onPageThumbnail: (pageId: string, dataUrl: string) => void,
  ): Promise<void> {
    const gen = ++this.generation;
    await preloadPagesBitmaps(pages);
    if (gen !== this.generation) return;

    await preloadTextFonts();
    if (gen !== this.generation) return;

    const activeIds = new Set(pages.map((p) => p.id));
    for (const id of this.cache.keys()) {
      if (!activeIds.has(id)) this.cache.delete(id);
    }

    for (const page of pages) {
      if (gen !== this.generation) return;

      const layerMap =
        page.id === currentPageId ? currentLayerMap : this.layerMapForPage(page);

      const canvas = await renderPageToCanvas(page, layerMap, {
        showPanels: true,
        maxWidth: THUMB_WIDTH,
      });
      let dataUrl: string;
      try {
        dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      } catch {
        continue;
      }
      this.cache.set(page.id, dataUrl);
      onPageThumbnail(page.id, dataUrl);
    }
  }

  private layerMapForPage(page: DocumentPage): Map<string, HTMLCanvasElement> {
    this.layerManager.sync(page, null, null);
    return this.layerManager.getMap();
  }
}
