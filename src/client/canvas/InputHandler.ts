import type { DocumentStore } from "../core/DocumentStore.ts";
import {
  cursorForPanelResizeHandle,
  hitTestPanelResizeHandle,
  pointInRect,
  type PanelResizeHandle,
} from "../core/panelLayouts.ts";
import type { DocumentPage, Layer, ObjectTransform, Panel, Point, Rect, Tool } from "../types/index.ts";
import {
  isDrawableLayer,
  isTextEditable,
  layerCanvasKey,
  objectPixelSize,
  pageToPanelLocal,
  panelToObjectLocal,
} from "../types/index.ts";
import type { BrushPreviewState } from "../ui/BrushCursorOverlay.ts";
import { CanvasRenderer, type Viewport } from "./CanvasRenderer.ts";

type DragMode =
  | "draw"
  | "resize-panel"
  | "move-object"
  | "resize-object"
  | "rotate-object"
  | null;
type ObjectResizeHandle = PanelResizeHandle;

const DRAW_DRAG_THRESHOLD = 0.004;
const PANEL_EDGE_HIT_PX = 8;
const OBJECT_EDGE_HIT_PX = 8;
const OBJECT_ROTATE_HANDLE_OFFSET_PX = 28;
const OBJECT_ROTATE_HANDLE_HIT_PX = 10;

export interface BrushSettings {
  color: string;
  size: number;
}

export class InputHandler {
  tool: Tool = "pen";
  brush: BrushSettings = { color: "#1a1a1a", size: 3 };

  private dragging = false;
  private dragMode: DragMode = null;
  private panelResizeHandle: PanelResizeHandle | null = null;
  private objectResizeHandle: ObjectResizeHandle | null = null;
  private dragStart: Point = { x: 0, y: 0 };
  private dragOriginRect: Rect | null = null;
  private dragOriginPanelRects: Map<string, Rect> | null = null;
  private dragOriginTransform: ObjectTransform | null = null;
  private objectPanelId: string | null = null;
  private objectLayerId: string | null = null;

  /** 描画中の対象 */
  private drawPanelId: string | null = null;
  private drawLayerId: string | null = null;
  private drawCtx: CanvasRenderingContext2D | null = null;
  private lastDrawPoint: Point | null = null;
  private drawPending = false;
  private pendingDrawPanelId: string | null = null;
  private pendingDrawLocal: Point | null = null;
  private hoverPanelResizeHandle: PanelResizeHandle | null = null;
  private hoverObjectResizeHandle: ObjectResizeHandle | null = null;
  private hoverObjectRotate = false;
  private hoverObjectMove = false;
  private rotateStartAngleRad: number | null = null;
  private brushPreview: BrushPreviewState | null = null;
  private lastPointer = { clientX: 0, clientY: 0, onCanvas: false };

  onChange: (() => void) | null = null;
  onCursorChange: (() => void) | null = null;
  onBrushPreviewChange: (() => void) | null = null;
  onEnterObjectMoveMode: (() => void) | null = null;
  onTextEditRequest: ((panelId: string, layerId: string, currentText: string) => void) | null = null;
  constructor(
    private renderer: CanvasRenderer,
    private store: DocumentStore,
    private getLayerCanvases: () => Map<string, HTMLCanvasElement>,
    private getViewport: () => Viewport,
  ) {
    const canvas = renderer.canvas;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("dblclick", this.onDoubleClick);
  }

  getInteractionCursor(): string | null {
    if (this.dragging) {
      if (this.dragMode === "move-object") {
        return "move";
      }
      if (this.dragMode === "resize-object" && this.objectResizeHandle) {
        return cursorForPanelResizeHandle(this.objectResizeHandle);
      }
      if (this.dragMode === "rotate-object") {
        return "grabbing";
      }
      if (this.dragMode === "resize-panel" && this.panelResizeHandle) {
        return cursorForPanelResizeHandle(this.panelResizeHandle);
      }
    }
    if (this.hoverObjectRotate) {
      return "grab";
    }
    if (this.hoverObjectResizeHandle) {
      return cursorForPanelResizeHandle(this.hoverObjectResizeHandle);
    }
    if (this.hoverPanelResizeHandle) {
      return cursorForPanelResizeHandle(this.hoverPanelResizeHandle);
    }
    if (this.hoverObjectMove) {
      return "move";
    }
    return null;
  }

  /** @deprecated getInteractionCursor を使用 */
  getHoverCursor(): string | null {
    return this.getInteractionCursor();
  }

  getBrushPreview(): BrushPreviewState | null {
    return this.brushPreview;
  }

  refreshBrushPreview(): void {
    if (!this.lastPointer.onCanvas) {
      this.brushPreview = null;
      this.onBrushPreviewChange?.();
      return;
    }
    this.updateBrushPreview(this.lastPointer.clientX, this.lastPointer.clientY);
  }

  private isBrushTool(): boolean {
    return this.tool === "pen" || this.tool === "eraser";
  }

  private updateBrushPreview(clientX: number, clientY: number): void {
    if (!this.isBrushTool()) {
      if (this.brushPreview) {
        this.brushPreview = null;
        this.onBrushPreviewChange?.();
      }
      return;
    }

    const rect = this.renderer.canvas.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    const page = this.pagePointFromClient(clientX, clientY);
    const scale = this.resolveBrushScale(page);
    const diameter = this.brush.size * scale;

    this.brushPreview = {
      x: cx,
      y: cy,
      diameter,
      eraser: this.tool === "eraser",
    };
    this.onBrushPreviewChange?.();
  }

  private resolveBrushScale(page: Point): number {
    const docPage = this.getPage();
    if (!docPage) return this.getViewport().scale;

    const objectHit = this.pickObjectAtPage(page);
    if (objectHit && isDrawableLayer(objectHit.layer) && !objectHit.layer.locked) {
      return this.brushScaleForLayer(objectHit.panel, objectHit.layer, docPage);
    }

    const panel = this.store.getSelectedPanel();
    const layer = this.store.getActiveLayer();
    if (panel && layer && isDrawableLayer(layer) && !layer.locked) {
      const panelLocal = pageToPanelLocal(page.x, page.y, panel);
      if (panelLocal) {
        const objectLocal = panelToObjectLocal(panelLocal, layer.object.transform);
        if (objectLocal) {
          return this.brushScaleForLayer(panel, layer, docPage);
        }
      }
    }

    return this.getViewport().scale;
  }

  private brushScaleForLayer(panel: Panel, layer: Layer, page: DocumentPage): number {
    const vp = this.getViewport();
    const panelPx = this.renderer.panelToPixel(panel.rect, page, vp);
    const t = layer.object.transform;
    const ow = panelPx.w * t.w;
    const oh = panelPx.h * t.h;
    const layerPx = objectPixelSize(t, panel, page.settings);
    return (ow / layerPx.width + oh / layerPx.height) / 2;
  }

  private getPage() {
    return this.store.getCurrentPage();
  }

  private panelEdgeThreshold(): { tx: number; ty: number } {
    const vp = this.getViewport();
    const page = this.getPage();
    if (!page) return { tx: 0, ty: 0 };
    const { width, height } = page.settings;
    const pageW = width * vp.scale;
    const pageH = height * vp.scale;
    return {
      tx: PANEL_EDGE_HIT_PX / pageW,
      ty: PANEL_EDGE_HIT_PX / pageH,
    };
  }

  private hitTestPanelBorder(page: Point): { panel: Panel; handle: PanelResizeHandle } | null {
    const { tx, ty } = this.panelEdgeThreshold();
    const docPage = this.getPage();
    if (!docPage) return null;
    const panels = [...docPage.panels].sort((a, b) => a.order - b.order);
    for (let i = panels.length - 1; i >= 0; i--) {
      const panel = panels[i]!;
      const handle = hitTestPanelResizeHandle(page.x, page.y, panel.rect, tx, ty);
      if (handle) return { panel, handle };
    }
    return null;
  }

  private updatePanelBorderHover(page: Point): void {
    const hit = this.hitTestPanelBorder(page);
    this.hoverPanelResizeHandle = hit?.handle ?? null;
  }

  private objectEdgeThreshold(panel: Panel): { tx: number; ty: number } {
    const vp = this.getViewport();
    const docPage = this.getPage();
    if (!docPage) return { tx: 0, ty: 0 };
    const { width, height } = docPage.settings;
    const panelPxW = panel.rect.w * width * vp.scale;
    const panelPxH = panel.rect.h * height * vp.scale;
    return {
      tx: OBJECT_EDGE_HIT_PX / panelPxW,
      ty: OBJECT_EDGE_HIT_PX / panelPxH,
    };
  }

  private hitTestObjectResize(
    panel: Panel,
    layer: Layer,
    panelLocal: Point,
  ): ObjectResizeHandle | null {
    const t = layer.object.transform;
    const { tx, ty } = this.objectEdgeThreshold(panel);
    return hitTestPanelResizeHandle(
      panelLocal.x,
      panelLocal.y,
      { x: t.x, y: t.y, w: t.w, h: t.h },
      tx,
      ty,
    );
  }

  private objectRotateHandlePoint(panel: Panel, t: ObjectTransform): Point {
    const page = this.getPage();
    if (!page) return { x: t.x + t.w / 2, y: t.y };
    const panelPx = this.renderer.panelToPixel(panel.rect, page, this.getViewport());
    const offsetY = OBJECT_ROTATE_HANDLE_OFFSET_PX / panelPx.h;

    const cx = t.x + t.w / 2;
    const cy = t.y + t.h / 2;
    const raw = { x: cx, y: t.y - offsetY };
    const dx = raw.x - cx;
    const dy = raw.y - cy;
    const fx = t.flipX ? -dx : dx;
    const rad = (t.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return {
      x: cx + fx * cos - dy * sin,
      y: cy + fx * sin + dy * cos,
    };
  }

  private hitTestObjectRotateHandle(panel: Panel, layer: Layer, panelLocal: Point): boolean {
    const p = this.objectRotateHandlePoint(panel, layer.object.transform);
    const page = this.getPage();
    if (!page) return false;
    const panelPx = this.renderer.panelToPixel(panel.rect, page, this.getViewport());
    const hitR = OBJECT_ROTATE_HANDLE_HIT_PX / Math.min(panelPx.w, panelPx.h);
    const dx = panelLocal.x - p.x;
    const dy = panelLocal.y - p.y;
    return dx * dx + dy * dy <= hitR * hitR;
  }

  private updateSelectedObjectResizeHover(page: Point): void {
    this.hoverObjectResizeHandle = null;
    this.hoverObjectRotate = false;
    const panel = this.store.getSelectedPanel();
    const layer = this.store.getActiveLayer();
    if (!panel || !layer?.visible || layer.locked) return;

    const panelLocal = pageToPanelLocal(page.x, page.y, panel);
    if (!panelLocal) return;

    if (this.hitTestObjectRotateHandle(panel, layer, panelLocal)) {
      this.hoverObjectRotate = true;
      return;
    }
    this.hoverObjectResizeHandle = this.hitTestObjectResize(panel, layer, panelLocal);
  }

  private updateObjectHover(page: Point): void {
    if (this.dragging) {
      this.hoverObjectMove = false;
      this.hoverObjectResizeHandle = null;
      this.hoverObjectRotate = false;
      return;
    }

    this.updateSelectedObjectResizeHover(page);
    if (this.hoverObjectRotate || this.hoverObjectResizeHandle) {
      this.hoverObjectMove = false;
      return;
    }

    const hit = this.pickObjectAtPage(page);
    this.hoverObjectMove = !!(hit && !isDrawableLayer(hit.layer) && !hit.layer.locked);
  }

  private updateHoverState(page: Point): void {
    const prevPanel = this.hoverPanelResizeHandle;
    const prevObjectResize = this.hoverObjectResizeHandle;
    const prevObjectRotate = this.hoverObjectRotate;
    const prevObject = this.hoverObjectMove;
    this.updateObjectHover(page);
    if (!this.hoverObjectResizeHandle && !this.hoverObjectRotate) {
      this.updatePanelBorderHover(page);
    } else {
      this.hoverPanelResizeHandle = null;
    }
    if (
      prevPanel !== this.hoverPanelResizeHandle ||
      prevObjectResize !== this.hoverObjectResizeHandle ||
      prevObjectRotate !== this.hoverObjectRotate ||
      prevObject !== this.hoverObjectMove
    ) {
      this.onCursorChange?.();
    }
  }

  private snapshotPanelRects(): Map<string, Rect> {
    const docPage = this.getPage();
    if (!docPage) return new Map();
    return new Map(docPage.panels.map((p) => [p.id, { ...p.rect }]));
  }

  /** 選択中オブジェクトの枠/角（コマ境界と重なっても優先） */
  private tryBeginSelectedObjectResize(page: Point): boolean {
    const panel = this.store.getSelectedPanel();
    const layer = this.store.getActiveLayer();
    if (!panel || !layer?.visible || layer.locked) return false;

    const panelLocal = pageToPanelLocal(page.x, page.y, panel);
    if (!panelLocal) return false;

    if (this.hitTestObjectRotateHandle(panel, layer, panelLocal)) {
      this.objectPanelId = panel.id;
      this.objectLayerId = layer.id;
      this.dragOriginTransform = { ...layer.object.transform };
      this.objectResizeHandle = null;
      this.dragMode = "rotate-object";
      const cx = layer.object.transform.x + layer.object.transform.w / 2;
      const cy = layer.object.transform.y + layer.object.transform.h / 2;
      this.rotateStartAngleRad = Math.atan2(panelLocal.y - cy, panelLocal.x - cx);
      this.onCursorChange?.();
      return true;
    }

    const handle = this.hitTestObjectResize(panel, layer, panelLocal);
    if (!handle) return false;

    this.objectPanelId = panel.id;
    this.objectLayerId = layer.id;
    this.dragOriginTransform = { ...layer.object.transform };
    this.objectResizeHandle = handle;
    this.dragMode = "resize-object";
    this.onCursorChange?.();
    return true;
  }

  private tryBeginPanelBorderDrag(page: Point): boolean {
    const hit = this.hitTestPanelBorder(page);
    if (!hit) return false;

    this.store.selectPanel(hit.panel.id);
    this.dragMode = "resize-panel";
    this.panelResizeHandle = hit.handle;
    this.dragOriginRect = { ...hit.panel.rect };
    this.dragOriginPanelRects = this.snapshotPanelRects();
    return true;
  }

  pagePointFromClient(clientX: number, clientY: number): Point {
    const rect = this.renderer.canvas.getBoundingClientRect();
    const page = this.getPage();
    if (!page) return { x: 0, y: 0 };
    return this.renderer.canvasToPage(
      clientX - rect.left,
      clientY - rect.top,
      page,
      this.getViewport(),
    );
  }

  hitTestPanelAt(page: Point): Panel | null {
    return this.hitTestPanel(page);
  }

  hitTestObjectAtClient(clientX: number, clientY: number): { panel: Panel; layer: Layer } | null {
    const page = this.pagePointFromClient(clientX, clientY);
    const hit = this.pickObjectAtPage(page);
    if (!hit) return null;
    return { panel: hit.panel, layer: hit.layer };
  }

  /** クリック位置のオブジェクトを返す（選択状態は変更しない） */
  private pickObjectAtPage(page: Point): { panel: Panel; layer: Layer; panelLocal: Point } | null {
    const panel = this.hitTestPanel(page);
    if (!panel) return null;
    const panelLocal = pageToPanelLocal(page.x, page.y, panel);
    if (!panelLocal) return null;
    const layer = this.store.hitTestObject(panel, panelLocal);
    if (!layer) return null;
    return { panel, layer, panelLocal };
  }

  /** クリック時のコマ・オブジェクト選択 */
  private applyClickSelection(page: Point): { panel: Panel; layer: Layer; panelLocal: Point } | null {
    const objectHit = this.pickObjectAtPage(page);
    if (objectHit) {
      this.store.selectPanel(objectHit.panel.id);
      this.store.setActiveLayer(objectHit.layer.id);
      return objectHit;
    }

    const panel = this.hitTestPanel(page);
    if (panel) {
      this.store.selectPanel(panel.id);
    } else {
      this.store.selectPanel(null);
    }
    return null;
  }

  /** オブジェクト選択後 — 枠/角でリサイズ、それ以外は移動（手書きは移動のみ除外） */
  private tryBeginObjectInteraction(
    objectHit: { panel: Panel; layer: Layer; panelLocal: Point },
  ): boolean {
    if (objectHit.layer.locked) return false;

    this.objectPanelId = objectHit.panel.id;
    this.objectLayerId = objectHit.layer.id;
    this.dragOriginTransform = { ...objectHit.layer.object.transform };

    const handle = this.hitTestObjectResize(
      objectHit.panel,
      objectHit.layer,
      objectHit.panelLocal,
    );
    if (handle) {
      this.objectResizeHandle = handle;
      this.rotateStartAngleRad = null;
      this.dragMode = "resize-object";
      this.onCursorChange?.();
      return true;
    }

    if (isDrawableLayer(objectHit.layer)) return false;

    this.objectResizeHandle = null;
    this.rotateStartAngleRad = null;
    this.dragMode = "move-object";
    this.onEnterObjectMoveMode?.();
    this.onCursorChange?.();
    return true;
  }

  private tryStartPendingDraw(page: Point): void {
    if (!this.drawPending || this.dragMode === "draw") return;
    if (this.pageDistance(this.dragStart, page) < DRAW_DRAG_THRESHOLD) return;

    const docPage = this.getPage();
    const panel = docPage?.panels.find((p) => p.id === this.pendingDrawPanelId);
    if (!panel || !this.pendingDrawLocal) {
      this.drawPending = false;
      return;
    }

    this.drawPending = false;
    this.dragMode = "draw";
    this.beginDraw(panel, this.pendingDrawLocal);
  }

  private pageDistance(a: Point, b: Point): number {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  private toPage(e: PointerEvent): Point {
    return this.pagePointFromClient(e.clientX, e.clientY);
  }

  private hitTestPanel(page: Point): Panel | null {
    const docPage = this.getPage();
    if (!docPage) return null;
    const panels = [...docPage.panels].sort((a, b) => a.order - b.order);
    for (let i = panels.length - 1; i >= 0; i--) {
      const p = panels[i]!;
      if (pointInRect(page.x, page.y, p.rect)) return p;
    }
    return null;
  }

  private beginDraw(panel: Panel, objectLocal: Point): void {
    const layer = panel.layers.find((l) => l.id === panel.activeLayerId);
    if (!layer || layer.locked || !isDrawableLayer(layer)) return;

    const canvases = this.getLayerCanvases();
    const c = canvases.get(layerCanvasKey(panel.id, layer.id));
    const ctx = c?.getContext("2d") ?? null;
    if (!ctx || !c) return;

    this.drawPanelId = panel.id;
    this.drawLayerId = layer.id;
    this.drawCtx = ctx;
    this.lastDrawPoint = objectLocal;
    this.strokeTo(objectLocal, objectLocal, c);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.renderer.canvas.setPointerCapture(e.pointerId);
    const page = this.toPage(e);
    this.dragStart = page;
    this.dragging = true;

    let objectHit: { panel: Panel; layer: Layer; panelLocal: Point } | null = null;

    if (this.tryBeginSelectedObjectResize(page)) {
      this.onChange?.();
      return;
    }

    objectHit = this.applyClickSelection(page);
    if (objectHit && this.tryBeginObjectInteraction(objectHit)) {
      this.onChange?.();
      return;
    }

    if (this.tryBeginPanelBorderDrag(page)) {
      this.onChange?.();
      return;
    }

    switch (this.tool) {
      case "select":
      case "object-move":
        break;
      case "pen":
      case "eraser": {
        if (!objectHit || !isDrawableLayer(objectHit.layer) || objectHit.layer.locked) break;
        const objectLocal = panelToObjectLocal(objectHit.panelLocal, objectHit.layer.object.transform);
        if (!objectLocal) break;
        this.drawPending = true;
        this.pendingDrawPanelId = objectHit.panel.id;
        this.pendingDrawLocal = objectLocal;
        break;
      }
    }
    this.onChange?.();
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.lastPointer = { clientX: e.clientX, clientY: e.clientY, onCanvas: true };
    this.updateBrushPreview(e.clientX, e.clientY);

    const page = this.toPage(e);

    if (!this.dragging) {
      this.updateHoverState(page);
      return;
    }
    this.tryStartPendingDraw(page);

    switch (this.dragMode) {
      case "draw": {
        if (this.drawCtx && this.lastDrawPoint && this.drawPanelId) {
          const docPage = this.getPage();
          const panel = docPage?.panels.find((p) => p.id === this.drawPanelId);
          if (!panel) break;
          const panelLocal = pageToPanelLocal(page.x, page.y, panel);
          if (!panelLocal) break;
          const layer = panel.layers.find((l) => l.id === this.drawLayerId);
          if (!layer) break;
          const objectLocal = panelToObjectLocal(panelLocal, layer.object.transform);
          if (!objectLocal) break;
          const canvases = this.getLayerCanvases();
          const c = canvases.get(layerCanvasKey(panel.id, this.drawLayerId!));
          if (!c) break;
          this.strokeTo(this.lastDrawPoint, objectLocal, c);
          this.lastDrawPoint = objectLocal;
        }
        break;
      }
      case "resize-panel": {
        if (
          this.store.selectedPanelId &&
          this.panelResizeHandle &&
          this.dragOriginPanelRects
        ) {
          this.store.resizePanelsByBoundary(
            this.store.selectedPanelId,
            this.panelResizeHandle,
            page,
            this.dragOriginPanelRects,
          );
        }
        break;
      }
      case "move-object": {
        if (!this.objectPanelId || !this.objectLayerId || !this.dragOriginTransform) break;
        const docPage = this.getPage();
        const panel = docPage?.panels.find((p) => p.id === this.objectPanelId);
        if (!panel) break;
        const startLocal = pageToPanelLocal(this.dragStart.x, this.dragStart.y, panel);
        const curLocal = pageToPanelLocal(page.x, page.y, panel);
        if (!startLocal || !curLocal) break;
        const dx = curLocal.x - startLocal.x;
        const dy = curLocal.y - startLocal.y;
        const t = this.dragOriginTransform;
        this.store.updateObjectTransform(this.objectPanelId, this.objectLayerId, {
          ...t,
          x: clamp(t.x + dx, 0, 1 - t.w),
          y: clamp(t.y + dy, 0, 1 - t.h),
        });
        break;
      }
      case "resize-object": {
        if (!this.objectPanelId || !this.objectLayerId || !this.dragOriginTransform || !this.objectResizeHandle) break;
        const docPage = this.getPage();
        const panel = docPage?.panels.find((p) => p.id === this.objectPanelId);
        if (!panel) break;
        const curLocal = pageToPanelLocal(page.x, page.y, panel);
        if (!curLocal) break;
        const r = this.resizeObjectRect(this.dragOriginTransform, curLocal, this.objectResizeHandle);
        this.store.updateObjectTransform(this.objectPanelId, this.objectLayerId, {
          ...this.dragOriginTransform,
          ...r,
        });
        break;
      }
      case "rotate-object": {
        if (!this.objectPanelId || !this.objectLayerId || !this.dragOriginTransform || this.rotateStartAngleRad === null) break;
        const docPage = this.getPage();
        const panel = docPage?.panels.find((p) => p.id === this.objectPanelId);
        if (!panel) break;
        const curLocal = pageToPanelLocal(page.x, page.y, panel);
        if (!curLocal) break;
        const cx = this.dragOriginTransform.x + this.dragOriginTransform.w / 2;
        const cy = this.dragOriginTransform.y + this.dragOriginTransform.h / 2;
        const cur = Math.atan2(curLocal.y - cy, curLocal.x - cx);
        let delta = ((cur - this.rotateStartAngleRad) * 180) / Math.PI;
        while (delta <= -180) delta += 360;
        while (delta > 180) delta -= 360;
        const next = this.dragOriginTransform.rotation + delta;
        this.store.updateObjectTransform(this.objectPanelId, this.objectLayerId, {
          ...this.dragOriginTransform,
          rotation: ((next % 360) + 360) % 360,
        });
        break;
      }
    }
    this.onChange?.();
  };

  private onPointerUp = (_e: PointerEvent): void => {
    if (!this.dragging) return;

    if (
      this.dragMode === "draw" &&
      (this.tool === "pen" || this.tool === "eraser") &&
      this.drawPanelId &&
      this.drawLayerId
    ) {
      const canvases = this.getLayerCanvases();
      const c = canvases.get(layerCanvasKey(this.drawPanelId, this.drawLayerId));
      if (c) {
        this.store.setHandDrawBitmap(
          this.drawPanelId,
          this.drawLayerId,
          c.toDataURL("image/png"),
        );
      }
    }

    this.dragging = false;
    this.dragMode = null;
    this.panelResizeHandle = null;
    this.objectResizeHandle = null;
    this.dragOriginRect = null;
    this.dragOriginPanelRects = null;
    this.dragOriginTransform = null;
    this.rotateStartAngleRad = null;
    this.objectPanelId = null;
    this.objectLayerId = null;
    this.drawPanelId = null;
    this.drawLayerId = null;
    this.drawCtx = null;
    this.lastDrawPoint = null;
    this.drawPending = false;
    this.pendingDrawPanelId = null;
    this.pendingDrawLocal = null;
    this.onChange?.();
    this.onCursorChange?.();
  };

  private onPointerLeave = (e: PointerEvent): void => {
    this.lastPointer.onCanvas = false;
    this.brushPreview = null;
    this.onBrushPreviewChange?.();

    if (this.dragging) {
      this.onPointerUp(e);
      return;
    }
    this.hoverPanelResizeHandle = null;
    this.hoverObjectResizeHandle = null;
    this.hoverObjectRotate = false;
    this.hoverObjectMove = false;
    this.onCursorChange?.();
  };
  private onDoubleClick = (e: MouseEvent): void => {
    const page = this.pagePointFromClient(e.clientX, e.clientY);
    const panel = this.hitTestPanel(page);
    if (!panel) return;
    const panelLocal = pageToPanelLocal(page.x, page.y, panel);
    if (!panelLocal) return;
    const layer = this.store.hitTestObject(panel, panelLocal);
    if (!layer || !isTextEditable(layer)) return;
    const currentText = (layer.object.data as { text: string }).text;
    this.onTextEditRequest?.(panel.id, layer.id, currentText);
  };

  private strokeTo(from: Point, to: Point, canvas: HTMLCanvasElement): void {
    if (!this.drawCtx) return;
    const ctx = this.drawCtx;
    const w = canvas.width;
    const h = canvas.height;

    ctx.save();
    if (this.tool === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0,0,0,1)";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = this.brush.color;
    }
    ctx.lineWidth = this.brush.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(from.x * w, from.y * h);
    ctx.lineTo(to.x * w, to.y * h);
    ctx.stroke();
    ctx.restore();
  }

  private resizeObjectRect(
    origin: ObjectTransform,
    panelLocal: Point,
    handle: ObjectResizeHandle,
  ): Pick<ObjectTransform, "x" | "y" | "w" | "h"> {
    let { x, y, w, h } = origin;
    switch (handle) {
      case "tl":
        w = origin.x + origin.w - panelLocal.x;
        h = origin.y + origin.h - panelLocal.y;
        x = panelLocal.x;
        y = panelLocal.y;
        break;
      case "tr":
        w = panelLocal.x - origin.x;
        h = origin.y + origin.h - panelLocal.y;
        y = panelLocal.y;
        break;
      case "bl":
        w = origin.x + origin.w - panelLocal.x;
        h = panelLocal.y - origin.y;
        x = panelLocal.x;
        break;
      case "br":
        w = panelLocal.x - origin.x;
        h = panelLocal.y - origin.y;
        break;
      case "t":
        h = origin.y + origin.h - panelLocal.y;
        y = panelLocal.y;
        break;
      case "b":
        h = panelLocal.y - origin.y;
        break;
      case "l":
        w = origin.x + origin.w - panelLocal.x;
        x = panelLocal.x;
        break;
      case "r":
        w = panelLocal.x - origin.x;
        break;
    }
    w = Math.max(w, 0.05);
    h = Math.max(h, 0.05);
    x = clamp(x, 0, 1 - w);
    y = clamp(y, 0, 1 - h);
    return { x, y, w, h };
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
