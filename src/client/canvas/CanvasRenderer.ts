import type { DocumentPage, Panel, Point, Rect } from "../types/index.ts";
import { getPanelLayers } from "./LayerCanvasManager.ts";

export interface Viewport {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface RenderOptions {
  showPanels: boolean;
  selectedPanelId: string | null;
  activeLayerId: string | null;
  /** レイヤーキャンバス (panelId:layerId → canvas) */
  layerCanvases: Map<string, HTMLCanvasElement>;
}

export class CanvasRenderer {
  private ctx: CanvasRenderingContext2D;
  readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
  }

  resize(width: number, height: number): void {
    const dpr = window.devicePixelRatio || 1;
    this.logicalW = width;
    this.logicalH = height;
    this.canvas.width = width * dpr;
    this.canvas.height = height * dpr;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** エクスポート用 — 論理pxと一致する1:1キャンバス */
  prepareLogicalSize(width: number, height: number): void {
    this.logicalW = width;
    this.logicalH = height;
    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private logicalW: number | null = null;
  private logicalH: number | null = null;

  /** ページ正規化座標 → キャンバス座標 */
  pageToCanvas(
    px: number,
    py: number,
    page: DocumentPage,
    vp: Viewport,
  ): Point {
    const { width, height } = page.settings;
    const pageW = width * vp.scale;
    const pageH = height * vp.scale;
    return {
      x: vp.offsetX + px * pageW,
      y: vp.offsetY + py * pageH,
    };
  }

  /** キャンバス座標 → ページ正規化座標 */
  canvasToPage(
    cx: number,
    cy: number,
    page: DocumentPage,
    vp: Viewport,
  ): Point {
    const { width, height } = page.settings;
    const pageW = width * vp.scale;
    const pageH = height * vp.scale;
    return {
      x: (cx - vp.offsetX) / pageW,
      y: (cy - vp.offsetY) / pageH,
    };
  }

  panelToPixel(rect: Rect, page: DocumentPage, vp: Viewport): Rect {
    const tl = this.pageToCanvas(rect.x, rect.y, page, vp);
    const br = this.pageToCanvas(rect.x + rect.w, rect.y + rect.h, page, vp);
    return { x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y };
  }

  computeViewport(
    page: DocumentPage,
    containerW: number,
    containerH: number,
    padding = 32,
  ): Viewport {
    const { width, height } = page.settings;
    const availW = containerW - padding * 2;
    const availH = containerH - padding * 2;
    const scale = Math.min(availW / width, availH / height);
    const pageW = width * scale;
    const pageH = height * scale;
    return {
      scale,
      offsetX: (containerW - pageW) / 2,
      offsetY: (containerH - pageH) / 2,
    };
  }

  render(page: DocumentPage, vp: Viewport, opts: RenderOptions): void {
    const { width, height } = page.settings;
    const dpr = window.devicePixelRatio || 1;
    const cw = this.logicalW ?? this.canvas.width / dpr;
    const ch = this.logicalH ?? this.canvas.height / dpr;

    this.ctx.clearRect(0, 0, cw, ch);

    this.ctx.fillStyle = "#2a2a2e";
    this.ctx.fillRect(0, 0, cw, ch);

    const pageRect = this.panelToPixel({ x: 0, y: 0, w: 1, h: 1 }, page, vp);

    this.ctx.fillStyle = page.settings.background;
    this.ctx.shadowColor = "rgba(0,0,0,0.4)";
    this.ctx.shadowBlur = 16;
    this.ctx.fillRect(pageRect.x, pageRect.y, pageRect.w, pageRect.h);
    this.ctx.shadowBlur = 0;

    const marginRatio = page.settings.margin / Math.min(width, height);
    const inner = {
      x: marginRatio,
      y: marginRatio * (width / height),
      w: 1 - marginRatio * 2,
      h: 1 - marginRatio * 2 * (width / height),
    };
    const innerPx = this.panelToPixel(inner, page, vp);
    this.ctx.strokeStyle = "rgba(0,0,0,0.06)";
    this.ctx.lineWidth = 1;
    this.ctx.strokeRect(innerPx.x, innerPx.y, innerPx.w, innerPx.h);

    if (page.settings.orientation === "landscape") {
      this.drawSpreadCenterLine(page, vp, pageRect);
    }

    // コマごとにレイヤー合成
    for (const panel of page.panels) {
      this.renderPanelLayers(panel, page, vp, opts.layerCanvases);
    }

    if (opts.showPanels) {
      this.drawPanels(page, vp, opts.selectedPanelId);
    }

    this.drawSelectedObject(page, vp, opts.selectedPanelId, opts.activeLayerId);
  }

  private renderPanelLayers(
    panel: Panel,
    page: DocumentPage,
    vp: Viewport,
    layerCanvases: Map<string, HTMLCanvasElement>,
  ): void {
    const px = this.panelToPixel(panel.rect, page, vp);
    const entries = getPanelLayers(panel, layerCanvases);

    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.rect(px.x, px.y, px.w, px.h);
    this.ctx.clip();

    for (const { layer, canvas } of entries) {
      if (!layer.visible) continue;
      const t = layer.object.transform;
      const ox = px.x + px.w * t.x;
      const oy = px.y + px.h * t.y;
      const ow = px.w * t.w;
      const oh = px.h * t.h;
      this.ctx.drawImage(canvas, ox, oy, ow, oh);
    }
    this.ctx.restore();
  }

  private drawPanels(
    page: DocumentPage,
    vp: Viewport,
    selectedId: string | null,
  ): void {
    const sorted = [...page.panels].sort((a, b) => b.order - a.order);

    for (const panel of sorted) {
      const px = this.panelToPixel(panel.rect, page, vp);
      const isSelected = panel.id === selectedId;

      this.ctx.strokeStyle = isSelected ? "#4a9eff" : "#1a1a1a";
      this.ctx.lineWidth = isSelected ? 3 : 2;
      this.ctx.strokeRect(px.x, px.y, px.w, px.h);

      const num = panel.order + 1;
      this.ctx.fillStyle = isSelected ? "#4a9eff" : "#666";
      this.ctx.font = "bold 14px sans-serif";
      this.ctx.textAlign = "right";
      this.ctx.fillText(String(num), px.x + px.w - 6, px.y + 18);
    }

    if (selectedId) {
      const panel = page.panels.find((p) => p.id === selectedId);
      if (panel) {
        this.drawResizeHandles(panel, page, vp);
      }
    }
  }

  private drawResizeHandles(panel: Panel, page: DocumentPage, vp: Viewport): void {
    const px = this.panelToPixel(panel.rect, page, vp);
    this.drawCornerHandles(px.x, px.y, px.w, px.h, "#4a9eff");
  }

  private drawSelectedObject(
    page: DocumentPage,
    vp: Viewport,
    selectedPanelId: string | null,
    activeLayerId: string | null,
  ): void {
    if (!selectedPanelId || !activeLayerId) return;
    const panel = page.panels.find((p) => p.id === selectedPanelId);
    if (!panel) return;
    const layer = panel.layers.find((l) => l.id === activeLayerId);
    if (!layer?.visible) return;

    const panelPx = this.panelToPixel(panel.rect, page, vp);
    const t = layer.object.transform;
    const x = panelPx.x + panelPx.w * t.x;
    const y = panelPx.y + panelPx.h * t.y;
    const w = panelPx.w * t.w;
    const h = panelPx.h * t.h;

    this.ctx.save();
    if (t.rotation !== 0 || t.flipX) {
      const cx = x + w / 2;
      const cy = y + h / 2;
      this.ctx.translate(cx, cy);
      if (t.flipX) this.ctx.scale(-1, 1);
      if (t.rotation !== 0) this.ctx.rotate((t.rotation * Math.PI) / 180);
      this.ctx.translate(-cx, -cy);
    }

    this.ctx.strokeStyle = "#e05555";
    this.ctx.lineWidth = 2;
    this.ctx.setLineDash([]);
    this.ctx.strokeRect(x, y, w, h);

    this.drawCornerHandles(x, y, w, h, "#e05555");
    this.drawRotateHandle(x, y, w, "#e05555");
    this.ctx.restore();
  }

  private drawRotateHandle(x: number, y: number, w: number, color: string): void {
    const stem = 28;
    const r = 5;
    const cx = x + w / 2;
    const topY = y;
    const handleY = y - stem;

    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = 1.5;
    this.ctx.beginPath();
    this.ctx.moveTo(cx, topY);
    this.ctx.lineTo(cx, handleY + r);
    this.ctx.stroke();

    this.ctx.fillStyle = "#fff";
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = 2;
    this.ctx.beginPath();
    this.ctx.arc(cx, handleY, r, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.stroke();
  }

  private drawCornerHandles(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
  ): void {
    const size = 8;
    const half = size / 2;
    const corners = [
      { cx: x, cy: y },
      { cx: x + w, cy: y },
      { cx: x, cy: y + h },
      { cx: x + w, cy: y + h },
    ];
    for (const { cx, cy } of corners) {
      this.ctx.fillStyle = color;
      this.ctx.fillRect(cx - half, cy - half, size, size);
      this.ctx.strokeStyle = "#fff";
      this.ctx.lineWidth = 1;
      this.ctx.strokeRect(cx - half, cy - half, size, size);
    }
  }

  /** 見開き — 左右ページの境界 */
  private drawSpreadCenterLine(
    page: DocumentPage,
    vp: Viewport,
    pageRect: Rect,
  ): void {
    const top = this.pageToCanvas(0.5, 0, page, vp);
    const bottom = this.pageToCanvas(0.5, 1, page, vp);
    this.ctx.save();
    this.ctx.strokeStyle = "rgba(0,0,0,0.15)";
    this.ctx.lineWidth = 1;
    this.ctx.setLineDash([6, 4]);
    this.ctx.beginPath();
    this.ctx.moveTo(top.x, pageRect.y);
    this.ctx.lineTo(bottom.x, pageRect.y + pageRect.h);
    this.ctx.stroke();
    this.ctx.setLineDash([]);
    this.ctx.restore();
  }

  drawPreviewRect(rect: Rect, page: DocumentPage, vp: Viewport): void {
    const px = this.panelToPixel(rect, page, vp);
    this.ctx.strokeStyle = "rgba(74,158,255,0.8)";
    this.ctx.lineWidth = 2;
    this.ctx.setLineDash([6, 4]);
    this.ctx.strokeRect(px.x, px.y, px.w, px.h);
    this.ctx.setLineDash([]);
  }

  drawSplitPreview(
    panel: Panel,
    direction: "horizontal" | "vertical",
    ratio: number,
    page: DocumentPage,
    vp: Viewport,
  ): void {
    const px = this.panelToPixel(panel.rect, page, vp);

    this.ctx.save();
    this.ctx.setLineDash([6, 4]);

    if (direction === "horizontal") {
      const splitY = px.y + px.h * ratio;
      this.ctx.fillStyle = "rgba(74,158,255,0.12)";
      this.ctx.fillRect(px.x, px.y, px.w, px.h * ratio);
      this.ctx.fillStyle = "rgba(74,158,255,0.06)";
      this.ctx.fillRect(px.x, splitY, px.w, px.h * (1 - ratio));
      this.ctx.strokeStyle = "#4a9eff";
      this.ctx.lineWidth = 2;
      this.ctx.beginPath();
      this.ctx.moveTo(px.x, splitY);
      this.ctx.lineTo(px.x + px.w, splitY);
      this.ctx.stroke();
    } else {
      const splitX = px.x + px.w * ratio;
      this.ctx.fillStyle = "rgba(74,158,255,0.12)";
      this.ctx.fillRect(px.x, px.y, px.w * ratio, px.h);
      this.ctx.fillStyle = "rgba(74,158,255,0.06)";
      this.ctx.fillRect(splitX, px.y, px.w * (1 - ratio), px.h);
      this.ctx.strokeStyle = "#4a9eff";
      this.ctx.lineWidth = 2;
      this.ctx.beginPath();
      this.ctx.moveTo(splitX, px.y);
      this.ctx.lineTo(splitX, px.y + px.h);
      this.ctx.stroke();
    }

    this.ctx.setLineDash([]);
    this.ctx.restore();
  }
}
