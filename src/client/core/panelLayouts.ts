import type { Panel, Point, Rect } from "../types/index.ts";

const PANEL_EDGE_EPS = 0.002;
const MIN_PANEL_SIZE = 0.05;

/** 矩形を水平/垂直に分割 */
export function splitPanel(
  rect: Rect,
  direction: "horizontal" | "vertical",
  ratio = 0.5,
): [Rect, Rect] {
  if (direction === "horizontal") {
    return [
      { x: rect.x, y: rect.y, w: rect.w, h: rect.h * ratio },
      { x: rect.x, y: rect.y + rect.h * ratio, w: rect.w, h: rect.h * (1 - ratio) },
    ];
  }
  return [
    { x: rect.x, y: rect.y, w: rect.w * ratio, h: rect.h },
    { x: rect.x + rect.w * ratio, y: rect.y, w: rect.w * (1 - ratio), h: rect.h },
  ];
}

/** 2つの正規化矩形が重なるか */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

/** 2つの正規化矩形の重なり面積 */
export function rectIntersectionArea(a: Rect, b: Rect): number {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? w * h : 0;
}

/** 点が矩形内か (正規化座標) */
export function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export type PanelResizeHandle = "tl" | "tr" | "bl" | "br" | "t" | "b" | "l" | "r";

/** コマ枠線付近のリサイズハンドルをヒットテスト */
export function hitTestPanelResizeHandle(
  px: number,
  py: number,
  rect: Rect,
  thresholdX: number,
  thresholdY: number,
): PanelResizeHandle | null {
  const { x, y, w, h } = rect;
  const right = x + w;
  const bottom = y + h;

  const nearLeft = Math.abs(px - x) <= thresholdX;
  const nearRight = Math.abs(px - right) <= thresholdX;
  const nearTop = Math.abs(py - y) <= thresholdY;
  const nearBottom = Math.abs(py - bottom) <= thresholdY;
  const withinX = px >= x - thresholdX && px <= right + thresholdX;
  const withinY = py >= y - thresholdY && py <= bottom + thresholdY;

  if (nearTop && nearLeft) return "tl";
  if (nearTop && nearRight) return "tr";
  if (nearBottom && nearLeft) return "bl";
  if (nearBottom && nearRight) return "br";
  if (nearTop && withinX) return "t";
  if (nearBottom && withinX) return "b";
  if (nearLeft && withinY) return "l";
  if (nearRight && withinY) return "r";
  return null;
}

export function cursorForPanelResizeHandle(handle: PanelResizeHandle): string {
  switch (handle) {
    case "tl":
    case "br":
      return "nwse-resize";
    case "tr":
    case "bl":
      return "nesw-resize";
    case "t":
    case "b":
      return "ns-resize";
    case "l":
    case "r":
      return "ew-resize";
  }
}

export interface PanelRectRef {
  id: string;
  rect: Rect;
}

function verticalOverlap(a: Rect, b: Rect): boolean {
  return a.y < b.y + b.h - PANEL_EDGE_EPS && a.y + a.h > b.y + PANEL_EDGE_EPS;
}

function horizontalOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w - PANEL_EDGE_EPS && a.x + a.w > b.x + PANEL_EDGE_EPS;
}

/** 指定コマの隣接コマ（共有辺）をすべて返す */
export function findPanelNeighbors(
  panels: PanelRectRef[],
  panelId: string,
  side: "left" | "right" | "top" | "bottom",
): string[] {
  const panel = panels.find((p) => p.id === panelId);
  if (!panel) return [];
  const r = panel.rect;
  const found: string[] = [];

  for (const other of panels) {
    if (other.id === panelId) continue;
    const o = other.rect;
    switch (side) {
      case "right":
        if (Math.abs(r.x + r.w - o.x) < PANEL_EDGE_EPS && verticalOverlap(r, o)) {
          found.push(other.id);
        }
        break;
      case "left":
        if (Math.abs(o.x + o.w - r.x) < PANEL_EDGE_EPS && verticalOverlap(r, o)) {
          found.push(other.id);
        }
        break;
      case "bottom":
        if (Math.abs(r.y + r.h - o.y) < PANEL_EDGE_EPS && horizontalOverlap(r, o)) {
          found.push(other.id);
        }
        break;
      case "top":
        if (Math.abs(o.y + o.h - r.y) < PANEL_EDGE_EPS && horizontalOverlap(r, o)) {
          found.push(other.id);
        }
        break;
    }
  }
  return found;
}

/** @deprecated findPanelNeighbors を使用 */
export function findPanelNeighbor(
  panels: PanelRectRef[],
  panelId: string,
  side: "left" | "right" | "top" | "bottom",
): string | null {
  return findPanelNeighbors(panels, panelId, side)[0] ?? null;
}

function edgesMatch(a: number, b: number): boolean {
  return Math.abs(a - b) < PANEL_EDGE_EPS;
}

export interface MergeablePanelPartner {
  id: string;
  side: "left" | "right" | "top" | "bottom";
}

/** 結合可能な隣接コマ（共有辺の長さが一致するもののみ） */
export function findMergeablePanelPartners(
  panels: PanelRectRef[],
  panelId: string,
): MergeablePanelPartner[] {
  const panel = panels.find((p) => p.id === panelId);
  if (!panel) return [];
  const r = panel.rect;
  const found: MergeablePanelPartner[] = [];

  for (const other of panels) {
    if (other.id === panelId) continue;
    const o = other.rect;

    // 左右結合 — 高さ（y, h）が一致し、垂直辺が接する
    if (
      edgesMatch(r.x + r.w, o.x) &&
      edgesMatch(r.y, o.y) &&
      edgesMatch(r.h, o.h)
    ) {
      found.push({ id: other.id, side: "right" });
      continue;
    }
    if (
      edgesMatch(o.x + o.w, r.x) &&
      edgesMatch(r.y, o.y) &&
      edgesMatch(r.h, o.h)
    ) {
      found.push({ id: other.id, side: "left" });
      continue;
    }

    // 上下結合 — 幅（x, w）が一致し、水平辺が接する
    if (
      edgesMatch(r.y + r.h, o.y) &&
      edgesMatch(r.x, o.x) &&
      edgesMatch(r.w, o.w)
    ) {
      found.push({ id: other.id, side: "bottom" });
      continue;
    }
    if (
      edgesMatch(o.y + o.h, r.y) &&
      edgesMatch(r.x, o.x) &&
      edgesMatch(r.w, o.w)
    ) {
      found.push({ id: other.id, side: "top" });
    }
  }

  return found;
}

/** 2矩形の外接矩形（結合後のコマ） */
export function unionPanelRects(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const right = Math.max(a.x + a.w, b.x + b.w);
  const bottom = Math.max(a.y + a.h, b.y + b.h);
  return { x, y, w: right - x, h: bottom - y };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function moveVerticalBoundary(
  panels: PanelRectRef[],
  panelId: string,
  side: "left" | "right",
  boundaryX: number,
  rects: Map<string, Rect>,
  origins: Map<string, Rect>,
  minSize: number,
): void {
  const a0 = origins.get(panelId)!;
  const aCur = rects.get(panelId)!;

  if (side === "right") {
    const neighborIds = findPanelNeighbors(panels, panelId, "right");
    const minX = a0.x + minSize;
    let maxX = 1;
    for (const id of neighborIds) {
      const b0 = origins.get(id)!;
      maxX = Math.min(maxX, b0.x + b0.w - minSize);
    }
    const x = clamp(boundaryX, minX, maxX);

    rects.set(panelId, { x: a0.x, y: aCur.y, w: x - a0.x, h: aCur.h });
    for (const id of neighborIds) {
      const b0 = origins.get(id)!;
      rects.set(id, { x, y: b0.y, w: b0.x + b0.w - x, h: b0.h });
    }
    return;
  }

  const neighborIds = findPanelNeighbors(panels, panelId, "left");
  let minX = 0;
  const maxX = a0.x + a0.w - minSize;
  for (const id of neighborIds) {
    const b0 = origins.get(id)!;
    minX = Math.max(minX, b0.x + minSize);
  }
  const x = clamp(boundaryX, minX, maxX);

  rects.set(panelId, { x, y: aCur.y, w: a0.x + a0.w - x, h: aCur.h });
  for (const id of neighborIds) {
    const b0 = origins.get(id)!;
    rects.set(id, { x: b0.x, y: b0.y, w: x - b0.x, h: b0.h });
  }
}

/** 同一水平線（上辺 y または下辺 y+h）に乗るコマ ID を返す */
function panelIdsOnHorizontalLine(
  panels: PanelRectRef[],
  lineY: number,
  edge: "top" | "bottom",
  origins: Map<string, Rect>,
): string[] {
  return panels
    .filter((p) => {
      const r = origins.get(p.id)!;
      return edge === "top" ? edgesMatch(r.y, lineY) : edgesMatch(r.y + r.h, lineY);
    })
    .map((p) => p.id);
}

function moveHorizontalBoundary(
  panels: PanelRectRef[],
  panelId: string,
  side: "top" | "bottom",
  boundaryY: number,
  rects: Map<string, Rect>,
  origins: Map<string, Rect>,
  minSize: number,
): void {
  const a0 = origins.get(panelId)!;
  const lineY = side === "bottom" ? a0.y + a0.h : a0.y;

  const aboveIds = panelIdsOnHorizontalLine(panels, lineY, "bottom", origins);
  const belowIds = panelIdsOnHorizontalLine(panels, lineY, "top", origins);

  let minY = 0;
  for (const id of aboveIds) {
    const p0 = origins.get(id)!;
    minY = Math.max(minY, p0.y + minSize);
  }
  let maxY = 1;
  for (const id of belowIds) {
    const p0 = origins.get(id)!;
    maxY = Math.min(maxY, p0.y + p0.h - minSize);
  }
  const y = clamp(boundaryY, minY, maxY);

  for (const id of aboveIds) {
    const p0 = origins.get(id)!;
    rects.set(id, { x: p0.x, y: p0.y, w: p0.w, h: y - p0.y });
  }
  for (const id of belowIds) {
    const p0 = origins.get(id)!;
    rects.set(id, { x: p0.x, y, w: p0.w, h: p0.y + p0.h - y });
  }
}

/** 枠線ドラッグ — 隣接コマがあれば共有境界として両方リサイズ */
export function resizePanelsBySharedBoundary(
  panels: PanelRectRef[],
  panelId: string,
  handle: PanelResizeHandle,
  page: Point,
  origins: Map<string, Rect>,
  minSize = MIN_PANEL_SIZE,
): Map<string, Rect> {
  const rects = new Map(origins);

  const affectsLeft = handle === "l" || handle === "tl" || handle === "bl";
  const affectsRight = handle === "r" || handle === "tr" || handle === "br";
  const affectsTop = handle === "t" || handle === "tl" || handle === "tr";
  const affectsBottom = handle === "b" || handle === "bl" || handle === "br";

  if (affectsLeft) moveVerticalBoundary(panels, panelId, "left", page.x, rects, origins, minSize);
  if (affectsRight) moveVerticalBoundary(panels, panelId, "right", page.x, rects, origins, minSize);
  if (affectsTop) moveHorizontalBoundary(panels, panelId, "top", page.y, rects, origins, minSize);
  if (affectsBottom) moveHorizontalBoundary(panels, panelId, "bottom", page.y, rects, origins, minSize);

  return rects;
}

const ROW_EPS = 0.002;

function rectsShareRow(a: Rect, b: Rect): boolean {
  return a.y < b.y + b.h - ROW_EPS && a.y + a.h > b.y + ROW_EPS;
}

/** 漫画読み順（右上→左→折り返し下）でコマ番号 (order) を 0 から付け直す */
export function assignPanelReadingOrder(panels: Panel[]): void {
  if (panels.length === 0) return;
  if (panels.length === 1) {
    panels[0]!.order = 0;
    return;
  }

  const items = panels.map((panel) => ({
    panel,
    cx: panel.rect.x + panel.rect.w / 2,
    top: panel.rect.y,
  }));

  const rows: typeof items[] = [];
  for (const item of items) {
    const row = rows.find((r) =>
      r.some((x) => rectsShareRow(x.panel.rect, item.panel.rect)),
    );
    if (row) row.push(item);
    else rows.push([item]);
  }

  rows.sort((a, b) => {
    const ay = Math.min(...a.map((x) => x.top));
    const by = Math.min(...b.map((x) => x.top));
    return ay - by;
  });

  let order = 0;
  for (const row of rows) {
    row.sort((a, b) => b.cx - a.cx);
    for (const item of row) {
      item.panel.order = order++;
    }
  }
}

export function comparePanelsReadingOrder(a: Panel, b: Panel): number {
  return a.order - b.order;
}