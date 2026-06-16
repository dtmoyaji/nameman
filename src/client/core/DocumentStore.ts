import type {
  DocumentPage,
  Layer,
  ObjectTemplateId,
  ObjectTransform,
  PageDocument,
  PageOrientation,
  PageSettings,
  PageSizePreset,
  Panel,
  Rect,
  TextWritingMode,
} from "../types/index.ts";
import {
  createDocumentPage,
  createLayer,
  createPanel,
  isBitmapObjectData,
  migrateDocument,
  normalizePageSettings,
  layoutMetricsForPageSize,
  textFontSizePtToPx,
  clampTextFontSize,
  transferPanelContentForMerge,
  transferPanelContentForSplit,
  transferPanelContentForSwap,
} from "../types/index.ts";
import { defaultTransformFor } from "./objectTemplates.ts";
import {
  splitPanel,
  resizePanelsBySharedBoundary,
  assignPanelReadingOrder,
  findMergeablePanelPartners,
  unionPanelRects,
  type PanelResizeHandle,
} from "./panelLayouts.ts";

export class DocumentStore {
  doc: PageDocument;
  selectedPageId: string;
  selectedPanelId: string | null = null;
  private listeners = new Set<() => void>();

  constructor(doc: PageDocument) {
    this.doc = doc;
    this.selectedPageId = doc.pages[0]?.id ?? "";
    this.syncPanelOrders();
    this.selectedPanelId = this.getCurrentPage()?.panels[0]?.id ?? null;
  }

  getCurrentPage(): DocumentPage | undefined {
    return this.doc.pages.find((p) => p.id === this.selectedPageId) ?? this.doc.pages[0];
  }

  findPanel(panelId: string): { page: DocumentPage; panel: Panel } | null {
    for (const page of this.doc.pages) {
      const panel = page.panels.find((p) => p.id === panelId);
      if (panel) return { page, panel };
    }
    return null;
  }

  private syncPanelOrdersFor(page: DocumentPage): void {
    assignPanelReadingOrder(page.panels);
    page.panels.sort((a, b) => a.order - b.order);
  }

  private syncPanelOrders(): void {
    for (const page of this.doc.pages) {
      this.syncPanelOrdersFor(page);
    }
  }

  private selectFirstPanelOf(page: DocumentPage): void {
    this.selectedPanelId = page.panels[0]?.id ?? null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(): void {
    for (const fn of this.listeners) fn();
  }

  getSelectedPanel(): Panel | undefined {
    const page = this.getCurrentPage();
    if (!page || !this.selectedPanelId) return undefined;
    return page.panels.find((p) => p.id === this.selectedPanelId);
  }

  getActiveLayer(): Layer | undefined {
    const panel = this.getSelectedPanel();
    if (!panel) return undefined;
    return panel.layers.find((l) => l.id === panel.activeLayerId);
  }

  setActiveLayer(layerId: string): void {
    const panel = this.getSelectedPanel();
    if (!panel) return;
    if (panel.layers.some((l) => l.id === layerId)) {
      panel.activeLayerId = layerId;
      this.notify();
    }
  }

  selectPage(pageId: string): void {
    if (!this.doc.pages.some((p) => p.id === pageId)) return;
    this.selectedPageId = pageId;
    this.selectFirstPanelOf(this.getCurrentPage()!);
    this.notify();
  }

  /** 末尾にページ追加 */
  addPage(): DocumentPage {
    const source = this.getCurrentPage();
    const page = createDocumentPage(
      source ? { ...source.settings } : undefined,
    );
    this.doc.pages.push(page);
    this.selectedPageId = page.id;
    this.selectFirstPanelOf(page);
    this.notify();
    return page;
  }

  /** 選択ページの直後に挿入 */
  insertPageAfter(): DocumentPage | null {
    const idx = this.doc.pages.findIndex((p) => p.id === this.selectedPageId);
    if (idx < 0) return null;
    const source = this.doc.pages[idx]!;
    const page = createDocumentPage({ ...source.settings });
    this.doc.pages.splice(idx + 1, 0, page);
    this.selectedPageId = page.id;
    this.selectFirstPanelOf(page);
    this.notify();
    return page;
  }

  removePage(pageId: string): void {
    if (this.doc.pages.length <= 1) return;
    const idx = this.doc.pages.findIndex((p) => p.id === pageId);
    if (idx < 0) return;
    this.doc.pages.splice(idx, 1);
    if (this.selectedPageId === pageId) {
      const next = this.doc.pages[Math.min(idx, this.doc.pages.length - 1)]!;
      this.selectedPageId = next.id;
      this.selectFirstPanelOf(next);
    }
    this.notify();
  }

  movePage(pageId: string, direction: "up" | "down"): void {
    const idx = this.doc.pages.findIndex((p) => p.id === pageId);
    if (idx < 0) return;
    const target = direction === "up" ? idx - 1 : idx + 1;
    if (target < 0 || target >= this.doc.pages.length) return;
    [this.doc.pages[idx], this.doc.pages[target]] = [
      this.doc.pages[target]!,
      this.doc.pages[idx]!,
    ];
    this.notify();
  }

  addObjectLayer(templateId: ObjectTemplateId, panelId?: string): Layer {
    const page = this.getCurrentPage();
    if (!page) throw new Error("No page selected");
    const pid = panelId ?? this.selectedPanelId;
    if (!pid) throw new Error("No panel selected");
    const panel = page.panels.find((p) => p.id === pid);
    if (!panel) throw new Error("Panel not found");

    const transform = defaultTransformFor(templateId);
    const fontSizePx = textFontSizePtToPx(page.settings.defaultTextFontSizePt);
    const layer = createLayer(templateId, transform, undefined, fontSizePx);
    panel.layers.push(layer);
    panel.activeLayerId = layer.id;
    this.selectedPanelId = pid;
    this.notify();
    return layer;
  }

  removeLayer(layerId: string): void {
    const panel = this.getSelectedPanel();
    if (!panel) return;
    this.removeLayerFromPanel(panel.id, layerId);
  }

  removeLayerFromPanel(panelId: string, layerId: string): void {
    const found = this.findPanel(panelId);
    if (!found) return;
    const { panel } = found;
    if (panel.layers.length === 0) return;

    panel.layers = panel.layers.filter((l) => l.id !== layerId);
    if (panel.activeLayerId === layerId) {
      panel.activeLayerId =
        panel.layers.length > 0 ? panel.layers[panel.layers.length - 1]!.id : null;
    }
    this.notify();
  }

  moveLayer(layerId: string, direction: "up" | "down"): void {
    const panel = this.getSelectedPanel();
    if (!panel) return;

    const idx = panel.layers.findIndex((l) => l.id === layerId);
    if (idx < 0) return;
    const target = direction === "up" ? idx + 1 : idx - 1;
    if (target < 0 || target >= panel.layers.length) return;
    [panel.layers[idx], panel.layers[target]] = [
      panel.layers[target]!,
      panel.layers[idx]!,
    ];
    this.notify();
  }

  updateLayer(layerId: string, patch: Partial<Pick<Layer, "name" | "visible" | "locked">>): void {
    const panel = this.getSelectedPanel();
    if (!panel) return;
    const layer = panel.layers.find((l) => l.id === layerId);
    if (!layer) return;
    Object.assign(layer, patch);
    this.notify();
  }

  updateObjectTransform(panelId: string, layerId: string, transform: ObjectTransform): void {
    const found = this.findPanel(panelId);
    if (!found) return;
    const layer = found.panel.layers.find((l) => l.id === layerId);
    if (!layer) return;
    layer.object.transform = transform;
    this.notify();
  }

  flipObjectHorizontal(panelId: string, layerId: string): void {
    const found = this.findPanel(panelId);
    if (!found) return;
    const layer = found.panel.layers.find((l) => l.id === layerId);
    if (!layer) return;
    const t = layer.object.transform;
    layer.object.transform = { ...t, flipX: !t.flipX };
    this.notify();
  }

  rotateObject(panelId: string, layerId: string, deltaDegrees: number): void {
    const found = this.findPanel(panelId);
    if (!found) return;
    const layer = found.panel.layers.find((l) => l.id === layerId);
    if (!layer) return;
    const t = layer.object.transform;
    const rotation = ((t.rotation + deltaDegrees) % 360 + 360) % 360;
    layer.object.transform = { ...t, rotation };
    this.notify();
  }

  setObjectRotation(panelId: string, layerId: string, rotation: number): void {
    const found = this.findPanel(panelId);
    if (!found) return;
    const layer = found.panel.layers.find((l) => l.id === layerId);
    if (!layer) return;
    const t = layer.object.transform;
    const normalized = ((rotation % 360) + 360) % 360;
    layer.object.transform = { ...t, rotation: normalized };
    this.notify();
  }

  setHandDrawBitmap(panelId: string, layerId: string, bitmap: string | null): void {
    const found = this.findPanel(panelId);
    if (!found) return;
    const layer = found.panel.layers.find((l) => l.id === layerId);
    if (!layer || !isBitmapObjectData(layer.object.data)) return;
    layer.object.data.bitmap = bitmap;
  }

  updateObjectText(panelId: string, layerId: string, text: string, fontSize?: number): void {
    const found = this.findPanel(panelId);
    if (!found) return;
    const layer = found.panel.layers.find((l) => l.id === layerId);
    if (!layer) return;
    const data = layer.object.data;
    if (
      data.kind === "text" ||
      data.kind === "figure" ||
      data.kind === "speech-round" ||
      data.kind === "speech-thought" ||
      data.kind === "speech-shout"
    ) {
      data.text = text;
      if (fontSize !== undefined) {
        data.fontSize = clampTextFontSize(fontSize);
      }
      this.notify();
    }
  }

  clearLayerObject(panelId: string, layerId: string): void {
    const found = this.findPanel(panelId);
    if (!found) return;
    const layer = found.panel.layers.find((l) => l.id === layerId);
    if (!layer) return;
    if (isBitmapObjectData(layer.object.data)) {
      layer.object.data.bitmap = null;
      this.notify();
    }
  }

  hitTestObject(panel: Panel, panelLocal: { x: number; y: number }): Layer | null {
    for (let i = panel.layers.length - 1; i >= 0; i--) {
      const layer = panel.layers[i]!;
      if (!layer.visible) continue;
      const t = layer.object.transform;
      if (
        panelLocal.x >= t.x &&
        panelLocal.x <= t.x + t.w &&
        panelLocal.y >= t.y &&
        panelLocal.y <= t.y + t.h
      ) {
        return layer;
      }
    }
    return null;
  }

  resizePanelsByBoundary(
    panelId: string,
    handle: PanelResizeHandle,
    page: { x: number; y: number },
    origins: Map<string, Rect>,
  ): void {
    const current = this.getCurrentPage();
    if (!current) return;
    const refs = current.panels.map((p) => ({
      id: p.id,
      rect: origins.get(p.id) ?? p.rect,
    }));
    const next = resizePanelsBySharedBoundary(refs, panelId, handle, page, origins);
    for (const panel of current.panels) {
      const rect = next.get(panel.id);
      if (rect) panel.rect = rect;
    }
    this.syncPanelOrdersFor(current);
    this.notify();
  }

  removePanel(id: string): void {
    const current = this.getCurrentPage();
    if (!current || current.panels.length <= 1) return;
    current.panels = current.panels.filter((p) => p.id !== id);
    if (this.selectedPanelId === id) {
      this.selectedPanelId = current.panels[0]?.id ?? null;
    }
    this.syncPanelOrdersFor(current);
    this.notify();
  }

  splitPanel(
    panelId: string,
    direction: "horizontal" | "vertical",
    ratio: number,
  ): void {
    const current = this.getCurrentPage();
    if (!current) return;
    const panel = current.panels.find((p) => p.id === panelId);
    if (!panel) return;

    const clamped = Math.max(0.05, Math.min(0.95, ratio));
    const parentRect = panel.rect;
    const prevActiveLayerId = panel.activeLayerId;

    const [firstRect, secondRect] = splitPanel(parentRect, direction, clamped);

    const layers = panel.layers.map((layer) => structuredClone(layer));

    const fitted = transferPanelContentForSplit(
      layers.map((l) => l.object.transform),
      parentRect,
      firstRect,
    );
    for (let i = 0; i < layers.length; i++) {
      layers[i]!.object.transform = fitted[i]!;
    }

    current.panels = current.panels.filter((p) => p.id !== panel.id);
    const p1 = createPanel(firstRect, 0, panel.gutter);
    const p2 = createPanel(secondRect, 0, panel.gutter);
    assignSplitPanelLayers(p1, layers, prevActiveLayerId);
    current.panels.push(p1, p2);
    this.syncPanelOrdersFor(current);
    this.selectedPanelId = p1.id;
    this.notify();
  }

  selectPanel(id: string | null): void {
    this.selectedPanelId = id;
    this.notify();
  }

  getPanelByDisplayNumber(displayNumber: number): Panel | undefined {
    return this.getCurrentPage()?.panels.find((p) => p.order + 1 === displayNumber);
  }

  swapPanelContent(panelIdA: string, panelIdB: string): void {
    const current = this.getCurrentPage();
    if (!current) return;
    const panelA = current.panels.find((p) => p.id === panelIdA);
    const panelB = current.panels.find((p) => p.id === panelIdB);
    if (!panelA || !panelB || panelA.id === panelB.id) return;

    const layersA = panelA.layers.map((l) => structuredClone(l));
    const layersB = panelB.layers.map((l) => structuredClone(l));
    const prevActiveA = panelA.activeLayerId;
    const prevActiveB = panelB.activeLayerId;

    panelA.layers = transferLayersToPanel(layersB, panelB.rect, panelA.rect);
    panelB.layers = transferLayersToPanel(layersA, panelA.rect, panelB.rect);

    panelA.activeLayerId = resolveActiveLayerId(panelA.layers, prevActiveB);
    panelB.activeLayerId = resolveActiveLayerId(panelB.layers, prevActiveA);

    this.syncPanelOrdersFor(current);
    this.notify();
  }

  mergePanels(primaryId: string, otherId: string): void {
    const current = this.getCurrentPage();
    if (!current) return;
    const primary = current.panels.find((p) => p.id === primaryId);
    const other = current.panels.find((p) => p.id === otherId);
    if (!primary || !other || primary.id === other.id) return;

    const refs = current.panels.map((p) => ({ id: p.id, rect: p.rect }));
    const mergeable = findMergeablePanelPartners(refs, primaryId);
    if (!mergeable.some((m) => m.id === otherId)) return;

    const mergedRect = unionPanelRects(primary.rect, other.rect);
    const prevActive = primary.activeLayerId ?? other.activeLayerId ?? null;

    const layersPrimary = mergeLayersToPanel(
      primary.layers.map((l) => structuredClone(l)),
      primary.rect,
      mergedRect,
    );
    const layersOther = mergeLayersToPanel(
      other.layers.map((l) => structuredClone(l)),
      other.rect,
      mergedRect,
    );

    primary.rect = mergedRect;
    primary.layers = [...layersPrimary, ...layersOther];
    primary.activeLayerId = resolveActiveLayerId(primary.layers, prevActive);

    current.panels = current.panels.filter((p) => p.id !== otherId);
    this.syncPanelOrdersFor(current);
    this.selectedPanelId = primaryId;
    this.notify();
  }

  toJSON(): string {
    return JSON.stringify(this.doc, null, 2);
  }

  loadJSON(json: string): void {
    const parsed = migrateDocument(JSON.parse(json));
    this.doc = parsed;
    this.selectedPageId = parsed.pages[0]?.id ?? "";
    this.syncPanelOrders();
    this.selectFirstPanelOf(this.getCurrentPage()!);
    this.notify();
  }

  setPageOrientation(orientation: PageOrientation): void {
    const page = this.getCurrentPage();
    if (!page) return;
    page.settings = normalizePageSettings({
      ...page.settings,
      orientation,
    });
    this.notify();
  }

  setPageTextWriting(textWriting: TextWritingMode): void {
    const page = this.getCurrentPage();
    if (!page) return;
    page.settings = normalizePageSettings({
      ...page.settings,
      textWriting,
    });
    this.notify();
  }

  setPageSize(pageSize: PageSizePreset): void {
    const page = this.getCurrentPage();
    if (!page) return;
    const metrics = layoutMetricsForPageSize(pageSize);
    page.settings = normalizePageSettings({
      ...page.settings,
      pageSize,
      margin: metrics.margin,
      gutter: metrics.gutter,
    });
    this.notify();
  }

  setPageDefaultTextFontSizePt(pt: number): void {
    const page = this.getCurrentPage();
    if (!page) return;
    page.settings = normalizePageSettings({
      ...page.settings,
      defaultTextFontSizePt: pt,
    });
    this.notify();
  }

  /** 現在ページのコマ配置（正規化矩形） */
  capturePanelLayout(): Rect[] {
    const page = this.getCurrentPage();
    if (!page) return [];
    return [...page.panels]
      .sort((a, b) => a.order - b.order)
      .map((p) => ({ ...p.rect }));
  }

  /** テンプレートを現在ページに適用（コマ内容はリセット） */
  applyPanelLayoutTemplate(panels: Rect[]): void {
    const page = this.getCurrentPage();
    if (!page || panels.length === 0) return;

    const gutter = page.settings.gutter;
    const next = panels.map((rect) => createPanel({ ...rect }, 0, gutter));
    assignPanelReadingOrder(next);
    page.panels = next;
    this.selectedPanelId = next[0]?.id ?? null;
    this.syncPanelOrdersFor(page);
    this.notify();
  }
}

function assignSplitPanelLayers(
  panel: Panel,
  layers: Layer[],
  prevActiveLayerId: string | null,
): void {
  panel.layers = layers;
  panel.activeLayerId = resolveActiveLayerId(layers, prevActiveLayerId);
}

function resolveActiveLayerId(
  layers: Layer[],
  prevActiveLayerId: string | null,
): string | null {
  if (layers.length === 0) return null;
  if (prevActiveLayerId && layers.some((l) => l.id === prevActiveLayerId)) {
    return prevActiveLayerId;
  }
  return layers[layers.length - 1]!.id;
}

function mergeLayersToPanel(
  layers: Layer[],
  sourceRect: Rect,
  destRect: Rect,
): Layer[] {
  if (layers.length === 0) return layers;

  const remapped = transferPanelContentForMerge(
    layers.map((l) => l.object.transform),
    sourceRect,
    destRect,
  );

  return layers.map((layer, i) => ({
    ...layer,
    object: {
      ...layer.object,
      transform: remapped[i]!,
    },
  }));
}

function transferLayersToPanel(
  layers: Layer[],
  sourceRect: Rect,
  destRect: Rect,
): Layer[] {
  if (layers.length === 0) return layers;

  const fitted = transferPanelContentForSwap(
    layers.map((l) => l.object.transform),
    sourceRect,
    destRect,
  );

  return layers.map((layer, i) => ({
    ...layer,
    object: {
      ...layer.object,
      transform: fitted[i]!,
    },
  }));
}
