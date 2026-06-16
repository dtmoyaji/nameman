/** 正規化座標 (0–1) の矩形 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ObjectTemplateId =
  | "hand-draw"
  | "speech-round"
  | "speech-thought"
  | "speech-shout"
  | "text"
  | "figure"
  | "rect"
  | "ellipse";

export interface ObjectTransform {
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  flipX: boolean;
}

export function normalizeObjectTransform(
  transform: Partial<ObjectTransform> & Pick<ObjectTransform, "x" | "y" | "w" | "h">,
): ObjectTransform {
  return {
    x: transform.x,
    y: transform.y,
    w: transform.w,
    h: transform.h,
    rotation: transform.rotation ?? 0,
    flipX: transform.flipX ?? false,
  };
}

export interface HandDrawObjectData {
  kind: "hand-draw";
  bitmap: string | null;
}

export interface SpeechRoundData {
  kind: "speech-round";
  text: string;
  fontSize: number;
  tailAngle: number;
}

export interface SpeechThoughtData {
  kind: "speech-thought";
  text: string;
  fontSize: number;
  tailAngle: number;
}

export interface SpeechShoutData {
  kind: "speech-shout";
  text: string;
  fontSize: number;
  tailAngle: number;
}

export interface TextObjectData {
  kind: "text";
  text: string;
  fontSize: number;
}

export interface RectObjectData {
  kind: "rect";
  strokeWidth: number;
}

export interface EllipseObjectData {
  kind: "ellipse";
  strokeWidth: number;
}

export interface FigureObjectData {
  kind: "figure";
  strokeWidth: number;
  text: string;
  fontSize: number;
}

export type LayerObjectData =
  | HandDrawObjectData
  | SpeechRoundData
  | SpeechThoughtData
  | SpeechShoutData
  | TextObjectData
  | RectObjectData
  | EllipseObjectData
  | FigureObjectData;

export interface LayerObject {
  templateId: ObjectTemplateId;
  transform: ObjectTransform;
  data: LayerObjectData;
}

/**
 * コマ内レイヤー — 重ね順・表示状態はここ（コマに属する）
 * 中身のオブジェクトは `object` に1つだけ載る
 */
export interface PanelLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  object: LayerObject;
}

/** 後方互換・JSON 上の名称。PanelLayer と同型 */
export type Layer = PanelLayer;

/** レイヤー（コマ側）だけを更新するときの属性 */
export type PanelLayerAttrs = Pick<PanelLayer, "name" | "visible" | "locked">;

export interface Panel {
  id: string;
  rect: Rect;
  /** 漫画読み順の付番（0始まり・右上→左→折り返し下） */
  order: number;
  gutter: number;
  layers: PanelLayer[];
  activeLayerId: string | null;
}

export type PageOrientation = "portrait" | "landscape";

/** 用紙サイズ（150dpi 相当） */
export type PageSizePreset = "a4" | "b4";

/** 吹き出し・テキストの組字方向（ページ全体で統一） */
export type TextWritingMode = "vertical" | "horizontal";

export interface PageSettings {
  pageSize: PageSizePreset;
  orientation: PageOrientation;
  /** 吹き出し・テキストの縦書き/横書き */
  textWriting: TextWritingMode;
  /** 新規テキスト・吹き出しの既定文字サイズ (pt) */
  defaultTextFontSizePt: number;
  width: number;
  height: number;
  margin: number;
  gutter: number;
  background: string;
}

export interface DocumentPage {
  id: string;
  settings: PageSettings;
  panels: Panel[];
}

/** ネーム原稿ドキュメント（複数ページ） */
export interface PageDocument {
  version: 4;
  name: string;
  pages: DocumentPage[];
}

/** @deprecated v3 単一ページ形式（読込時のみ） */
export interface LegacyPageDocumentV3 {
  version: 3;
  name: string;
  settings: PageSettings;
  panels: Panel[];
}

export type Tool =
  | "select"
  | "object-move"
  | "pen"
  | "eraser";

export interface Point {
  x: number;
  y: number;
}

/** 150dpi — A4 210×297mm / B4 257×364mm */
export const PAGE_DPI = 150;

export const PAGE_PRESETS: Record<
  PageSizePreset,
  { width: number; height: number; label: string }
> = {
  a4: { width: 1240, height: 1754, label: "A4" },
  b4: { width: 1518, height: 2150, label: "B4" },
};

/** @deprecated PAGE_PRESETS.a4 を使用 */
export const PAGE_BASE = PAGE_PRESETS.a4;

export function layoutMetricsForPageSize(pageSize: PageSizePreset): Pick<PageSettings, "margin" | "gutter"> {
  const ratio = PAGE_PRESETS[pageSize].width / PAGE_PRESETS.a4.width;
  return {
    margin: Math.round(48 * ratio),
    gutter: Math.round(12 * ratio),
  };
}

function inferPageSize(width: number, height: number): PageSizePreset {
  const singleW = width > height * 1.2 ? width / 2 : width;
  return singleW >= (PAGE_PRESETS.a4.width + PAGE_PRESETS.b4.width) / 2 ? "b4" : "a4";
}

export function pageSizeForOrientation(
  pageSize: PageSizePreset,
  orientation: PageOrientation,
): { width: number; height: number } {
  const base = PAGE_PRESETS[pageSize];
  if (orientation === "landscape") {
    return { width: base.width * 2, height: base.height };
  }
  return { width: base.width, height: base.height };
}

export const DEFAULT_TEXT_FONT_SIZE_PT = 34;
export const TEXT_FONT_SIZE_PT_MIN = 8;
export const TEXT_FONT_SIZE_PT_MAX = 96;

/** pt → 描画 px（PAGE_DPI 基準） */
export function textFontSizePtToPx(pt: number): number {
  return Math.round((pt * PAGE_DPI) / 72);
}

/** 描画 px → pt */
export function textFontSizePxToPt(px: number): number {
  return Math.round((px * 72) / PAGE_DPI);
}

export function clampTextFontSizePt(pt: number): number {
  return Math.max(
    TEXT_FONT_SIZE_PT_MIN,
    Math.min(TEXT_FONT_SIZE_PT_MAX, Math.round(pt)),
  );
}

export function normalizePageSettings(settings: {
  pageSize?: PageSizePreset;
  orientation?: PageOrientation;
  textWriting?: TextWritingMode;
  defaultTextFontSizePt?: number;
  width?: number;
  height?: number;
  margin?: number;
  gutter?: number;
  background: string;
}): PageSettings {
  const width = settings.width ?? PAGE_PRESETS.a4.width;
  const height = settings.height ?? PAGE_PRESETS.a4.height;
  const orientation: PageOrientation =
    settings.orientation ?? (width > height * 1.2 ? "landscape" : "portrait");
  const pageSize = settings.pageSize ?? inferPageSize(width, height);
  const size = pageSizeForOrientation(pageSize, orientation);
  const metrics = layoutMetricsForPageSize(pageSize);
  const textWriting: TextWritingMode = settings.textWriting ?? "vertical";
  return {
    pageSize,
    orientation,
    textWriting,
    defaultTextFontSizePt: clampTextFontSizePt(
      settings.defaultTextFontSizePt ?? DEFAULT_TEXT_FONT_SIZE_PT,
    ),
    width: size.width,
    height: size.height,
    margin: settings.margin ?? metrics.margin,
    gutter: settings.gutter ?? metrics.gutter,
    background: settings.background,
  };
}

/** ネーム原稿のデフォルト — A4 縦 */
export const DEFAULT_PAGE: PageSettings = normalizePageSettings({
  pageSize: "a4",
  orientation: "portrait",
  textWriting: "vertical",
  background: "#ffffff",
});

export function createId(): string {
  return crypto.randomUUID();
}

/** @deprecated clampTextFontSizePt を使用 */
export const TEXT_FONT_SIZE_MIN = textFontSizePtToPx(TEXT_FONT_SIZE_PT_MIN);
/** @deprecated clampTextFontSizePt を使用 */
export const TEXT_FONT_SIZE_MAX = textFontSizePtToPx(TEXT_FONT_SIZE_PT_MAX);

export function defaultTextFontSizePx(defaultTextFontSizePt = DEFAULT_TEXT_FONT_SIZE_PT): number {
  return textFontSizePtToPx(defaultTextFontSizePt);
}

/** @deprecated defaultTextFontSizePx を使用 */
export function defaultFontSizeForTemplate(_templateId: ObjectTemplateId): number {
  return defaultTextFontSizePx();
}

export function clampTextFontSize(sizePx: number): number {
  return textFontSizePtToPx(clampTextFontSizePt(textFontSizePxToPt(sizePx)));
}

export function getLayerFontSize(layer: Layer, defaultTextFontSizePt = DEFAULT_TEXT_FONT_SIZE_PT): number {
  const data = layer.object.data;
  if ("fontSize" in data && typeof data.fontSize === "number") {
    return clampTextFontSize(data.fontSize);
  }
  return defaultTextFontSizePx(defaultTextFontSizePt);
}

function normalizeTextObjectData(
  data: LayerObjectData,
  templateId: ObjectTemplateId,
  defaultTextFontSizePt = DEFAULT_TEXT_FONT_SIZE_PT,
): LayerObjectData {
  switch (data.kind) {
    case "speech-round":
    case "speech-thought":
    case "speech-shout":
    case "text":
    case "figure":
      return {
        ...data,
        fontSize: clampTextFontSize(
          "fontSize" in data && typeof data.fontSize === "number"
            ? data.fontSize
            : defaultTextFontSizePx(defaultTextFontSizePt),
        ),
      };
    default:
      return data;
  }
}

export function createObjectData(
  templateId: ObjectTemplateId,
  fontSizePx = defaultTextFontSizePx(),
): LayerObjectData {
  switch (templateId) {
    case "hand-draw":
      return { kind: "hand-draw", bitmap: null };
    case "speech-round":
      return { kind: "speech-round", text: "……", fontSize: fontSizePx, tailAngle: 225 };
    case "speech-thought":
      return { kind: "speech-thought", text: "……", fontSize: fontSizePx, tailAngle: 225 };
    case "speech-shout":
      return { kind: "speech-shout", text: "！！", fontSize: fontSizePx, tailAngle: 225 };
    case "text":
      return { kind: "text", text: "テキスト", fontSize: fontSizePx };
    case "figure":
      return { kind: "figure", strokeWidth: 2, text: "", fontSize: fontSizePx };
    case "rect":
      return { kind: "rect", strokeWidth: 2 };
    case "ellipse":
      return { kind: "ellipse", strokeWidth: 2 };
  }
}

export function createLayerObject(
  templateId: ObjectTemplateId,
  transform: ObjectTransform,
  fontSizePx?: number,
): LayerObject {
  return {
    templateId,
    transform,
    data: createObjectData(templateId, fontSizePx),
  };
}

export function createLayer(
  templateId: ObjectTemplateId,
  transform: ObjectTransform,
  name?: string,
  fontSizePx?: number,
): PanelLayer {
  const tpl = templateId;
  const labels: Record<ObjectTemplateId, string> = {
    "hand-draw": "手書き",
    "speech-round": "丸フキダシ",
    "speech-thought": "思考",
    "speech-shout": "叫び",
    text: "テキスト",
    figure: "人物",
    rect: "矩形",
    ellipse: "楕円",
  };
  return {
    id: createId(),
    name: name ?? labels[tpl],
    visible: true,
    locked: false,
    object: createLayerObject(templateId, transform, fontSizePx),
  };
}

export function createPanel(rect: Rect, order: number, gutter = 0): Panel {
  return { id: createId(), rect, order, gutter, layers: [], activeLayerId: null };
}

export function createDocumentPage(settings: PageSettings = { ...DEFAULT_PAGE }): DocumentPage {
  return {
    id: createId(),
    settings: normalizePageSettings(settings),
    panels: [createPanel({ x: 0, y: 0, w: 1, h: 1 }, 0)],
  };
}

export function createDefaultDocument(): PageDocument {
  return {
    version: 4,
    name: "無題のネーム",
    pages: [createDocumentPage()],
  };
}

export function panelPixelSize(
  panel: Panel,
  settings: PageSettings,
): { width: number; height: number } {
  return {
    width: Math.max(1, Math.round(panel.rect.w * settings.width)),
    height: Math.max(1, Math.round(panel.rect.h * settings.height)),
  };
}

export function objectPixelSize(
  transform: ObjectTransform,
  panel: Panel,
  settings: PageSettings,
): { width: number; height: number } {
  const panelPx = panelPixelSize(panel, settings);
  return {
    width: Math.max(1, Math.round(transform.w * panelPx.width)),
    height: Math.max(1, Math.round(transform.h * panelPx.height)),
  };
}

export function pageToPanelLocal(pageX: number, pageY: number, panel: Panel): Point | null {
  const lx = (pageX - panel.rect.x) / panel.rect.w;
  const ly = (pageY - panel.rect.y) / panel.rect.h;
  if (lx < 0 || lx > 1 || ly < 0 || ly > 1) return null;
  return { x: lx, y: ly };
}

/** オブジェクト transform（コマローカル）→ ページ正規化矩形 */
export function objectTransformToPageRect(
  transform: ObjectTransform,
  panelRect: Rect,
): Rect {
  return {
    x: panelRect.x + panelRect.w * transform.x,
    y: panelRect.y + panelRect.h * transform.y,
    w: panelRect.w * transform.w,
    h: panelRect.h * transform.h,
  };
}

/** ページ正規化矩形 → オブジェクト transform（コマローカル） */
export function pageRectToObjectTransform(
  pageRect: Rect,
  panelRect: Rect,
  rotation: number,
  flipX = false,
): ObjectTransform {
  return normalizeObjectTransform({
    x: (pageRect.x - panelRect.x) / panelRect.w,
    y: (pageRect.y - panelRect.y) / panelRect.h,
    w: pageRect.w / panelRect.w,
    h: pageRect.h / panelRect.h,
    rotation,
    flipX,
  });
}

/** 親コマ → 子コマへページ上の位置・サイズを保って写す */
export function remapObjectToChildPanel(
  transform: ObjectTransform,
  parentRect: Rect,
  childRect: Rect,
): ObjectTransform {
  const pageRect = objectTransformToPageRect(transform, parentRect);
  return pageRectToObjectTransform(pageRect, childRect, transform.rotation, transform.flipX);
}

/** ページ上の矩形を親コマローカル (0–1) 矩形へ */
export function pageRectToParentLocal(pageRect: Rect, parentRect: Rect): Rect {
  return {
    x: (pageRect.x - parentRect.x) / parentRect.w,
    y: (pageRect.y - parentRect.y) / parentRect.h,
    w: pageRect.w / parentRect.w,
    h: pageRect.h / parentRect.h,
  };
}

/** 指定点を基準にオブジェクト群を均一縮尺 */
export function scaleObjectGroupUniform(
  transforms: ObjectTransform[],
  anchorX: number,
  anchorY: number,
  scale: number,
): ObjectTransform[] {
  return transforms.map((t) => ({
    x: anchorX + (t.x - anchorX) * scale,
    y: anchorY + (t.y - anchorY) * scale,
    w: t.w * scale,
    h: t.h * scale,
    rotation: t.rotation,
    flipX: t.flipX,
  }));
}

/** コマ全体 (0–1) を1枚の絵として均一縮尺し、第1分割領域（親ローカル）に収める */
export function scalePanelContentForSplit(
  transforms: ObjectTransform[],
  parentRect: Rect,
  firstChildPageRect: Rect,
): ObjectTransform[] {
  if (transforms.length === 0) return transforms;

  const target = pageRectToParentLocal(firstChildPageRect, parentRect);
  // 基準はオブジェクトの外接矩形ではなく、親コマの座標系 (0,0,1,1)
  const s = Math.min(target.w, target.h);

  const scaled = scaleObjectGroupUniform(transforms, 0, 0, s);

  return scaled.map((t) => ({
    ...t,
    x: t.x + target.x,
    y: t.y + target.y,
  }));
}

/** コマ分割 — 親コマ (0–1) を1枚の絵として第1領域へ縮尺してから子コマへ写す */
export function transferPanelContentForSplit(
  transforms: ObjectTransform[],
  parentRect: Rect,
  firstChildPageRect: Rect,
): ObjectTransform[] {
  const scaled = scalePanelContentForSplit(transforms, parentRect, firstChildPageRect);
  const remapped = scaled.map((t) => remapObjectToChildPanel(t, parentRect, firstChildPageRect));
  return shrinkPanelContentToFit(remapped);
}

/**
 * コマ結合 — ページ上の位置・サイズを変えず、新コマのローカル座標へ写す。
 * 境界線が消えただけに見える（縮尺なし）。
 */
export function transferPanelContentForMerge(
  transforms: ObjectTransform[],
  sourcePanelRect: Rect,
  destPanelRect: Rect,
): ObjectTransform[] {
  return transforms.map((t) =>
    remapObjectToChildPanel(t, sourcePanelRect, destPanelRect),
  );
}

/**
 * コマ入れ替え — 元コマ (0–1) を1枚の絵として均一縮尺し、移動先コマへ再配置。
 * 縮尺率はコマの幅・高さ比の幾何平均（往復で打ち消し合う）。
 * 親コマ内オフセット写像（分割専用）は使わない。
 */
export function transferPanelContentForSwap(
  transforms: ObjectTransform[],
  sourcePanelRect: Rect,
  destPanelRect: Rect,
): ObjectTransform[] {
  if (transforms.length === 0) return transforms;

  const rw = destPanelRect.w / sourcePanelRect.w;
  const rh = destPanelRect.h / sourcePanelRect.h;
  const s = Math.sqrt(rw * rh);

  const ax = sourcePanelRect.x;
  const ay = sourcePanelRect.y;
  const dx = destPanelRect.x - ax;
  const dy = destPanelRect.y - ay;

  return shrinkPanelContentToFit(
    transforms.map((t) => {
      const pageRect = objectTransformToPageRect(t, sourcePanelRect);
      const scaledPage = {
        x: ax + (pageRect.x - ax) * s + dx,
        y: ay + (pageRect.y - ay) * s + dy,
        w: pageRect.w * s,
        h: pageRect.h * s,
      };
      return pageRectToObjectTransform(scaledPage, destPanelRect, t.rotation, t.flipX);
    }),
  );
}

/** オブジェクト群を均一縮尺＋平行移動で指定矩形内に収める（配置間隔比率を維持） */
export function fitObjectGroupIntoRect(
  transforms: ObjectTransform[],
  target: Rect,
): ObjectTransform[] {
  if (transforms.length === 0) return transforms;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const t of transforms) {
    minX = Math.min(minX, t.x);
    minY = Math.min(minY, t.y);
    maxX = Math.max(maxX, t.x + t.w);
    maxY = Math.max(maxY, t.y + t.h);
  }

  const bboxW = maxX - minX;
  const bboxH = maxY - minY;
  if (bboxW <= 0 || bboxH <= 0) return transforms;

  const s = Math.min(target.w / bboxW, target.h / bboxH);

  return transforms.map((t) => ({
    ...t,
    x: target.x + (t.x - minX) * s,
    y: target.y + (t.y - minY) * s,
    w: t.w * s,
    h: t.h * s,
  }));
}

const PANEL_LOCAL_BOUNDS: Rect = { x: 0, y: 0, w: 1, h: 1 };
const PANEL_BOUNDS_EPS = 1e-6;

/** コマローカル (0–1) からはみ出しているとき、内容全体を均一縮尺して収める */
export function shrinkPanelContentToFit(
  transforms: ObjectTransform[],
): ObjectTransform[] {
  if (transforms.length === 0) return transforms;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const t of transforms) {
    minX = Math.min(minX, t.x);
    minY = Math.min(minY, t.y);
    maxX = Math.max(maxX, t.x + t.w);
    maxY = Math.max(maxY, t.y + t.h);
  }

  if (
    minX >= -PANEL_BOUNDS_EPS &&
    minY >= -PANEL_BOUNDS_EPS &&
    maxX <= 1 + PANEL_BOUNDS_EPS &&
    maxY <= 1 + PANEL_BOUNDS_EPS
  ) {
    return transforms;
  }

  return fitObjectGroupIntoRect(transforms, PANEL_LOCAL_BOUNDS);
}

/** パネルローカル → オブジェクトローカル (0–1) */
export function panelToObjectLocal(
  panelLocal: Point,
  transform: ObjectTransform,
): Point | null {
  const ox = (panelLocal.x - transform.x) / transform.w;
  const oy = (panelLocal.y - transform.y) / transform.h;
  if (ox < 0 || ox > 1 || oy < 0 || oy > 1) return null;
  return { x: ox, y: oy };
}

export function pointInTransform(px: number, py: number, t: ObjectTransform): boolean {
  return px >= t.x && px <= t.x + t.w && py >= t.y && py <= t.y + t.h;
}

export function layerCanvasKey(panelId: string, layerId: string): string {
  return `${panelId}:${layerId}`;
}

interface LayerV2 {
  id: string;
  name: string;
  visible: boolean;
  opacity?: number;
  locked: boolean;
  bitmap?: string | null;
}

interface PageDocumentV2 {
  version: 2;
  name: string;
  settings: PageSettings;
  panels: (Omit<Panel, "layers"> & { layers: LayerV2[] })[];
}

interface PageDocumentV1 {
  version: 1;
  name: string;
  settings: PageSettings;
  panels: Omit<Panel, "layers" | "activeLayerId">[];
  layers: LayerV2[];
  activeLayerId: string;
}

function migrateLayerV2(layer: LayerV2): PanelLayer {
  return {
    id: layer.id,
    name: layer.name === "下書き" ? "手書き" : layer.name,
    visible: layer.visible,
    locked: layer.locked,
    object: {
      templateId: "hand-draw",
      transform: { x: 0, y: 0, w: 1, h: 1, rotation: 0, flipX: false },
      data: { kind: "hand-draw", bitmap: layer.bitmap ?? null },
    },
  };
}

function normalizeLayer(layer: PanelLayer, defaultTextFontSizePt: number): PanelLayer {
  const obj = layer.object;
  const kind = (obj.data as { kind: string }).kind;
  const isLegacySketch = (obj.templateId as string) === "sketch" || kind === "sketch";
  if (isLegacySketch) {
    const bitmap =
      kind === "hand-draw" || kind === "sketch"
        ? (obj.data as HandDrawObjectData).bitmap ?? null
        : null;

    return {
      ...layer,
      name: layer.name === "下書き" ? "手書き" : layer.name,
      object: {
        templateId: "hand-draw",
        transform: normalizeObjectTransform(obj.transform),
        data: { kind: "hand-draw", bitmap },
      },
    };
  }

  return {
    ...layer,
    object: {
      ...obj,
      transform: normalizeObjectTransform(obj.transform),
      data: normalizeTextObjectData(obj.data, obj.templateId, defaultTextFontSizePt),
    },
  };
}

function normalizePanel(panel: Panel, defaultTextFontSizePt: number): Panel {
  const layers = panel.layers.map((l) => normalizeLayer(l, defaultTextFontSizePt));
  if (layers.length === 0) {
    return { ...panel, layers, activeLayerId: null };
  }
  const activeLayerId =
    panel.activeLayerId && layers.some((l) => l.id === panel.activeLayerId)
      ? panel.activeLayerId
      : layers[layers.length - 1]!.id;
  return { ...panel, layers, activeLayerId };
}

function normalizeDocumentPage(page: DocumentPage): DocumentPage {
  const defaultTextFontSizePt = page.settings.defaultTextFontSizePt ?? DEFAULT_TEXT_FONT_SIZE_PT;
  return {
    ...page,
    settings: normalizePageSettings(page.settings),
    panels: page.panels.map((p) => normalizePanel(p, defaultTextFontSizePt)),
  };
}

function normalizeDocument(doc: PageDocument): PageDocument {
  return {
    ...doc,
    pages: doc.pages.map(normalizeDocumentPage),
  };
}

function migrateV3ToV4(v3: LegacyPageDocumentV3): PageDocument {
  return normalizeDocument({
    version: 4,
    name: v3.name,
    pages: [
      normalizeDocumentPage({
        id: createId(),
        settings: v3.settings,
        panels: v3.panels,
      }),
    ],
  });
}

export function migrateDocument(raw: unknown): PageDocument {
  const doc = raw as PageDocument | LegacyPageDocumentV3 | PageDocumentV2 | PageDocumentV1;

  if (doc.version === 4) return normalizeDocument(doc as PageDocument);

  if (doc.version === 3) return migrateV3ToV4(doc as LegacyPageDocumentV3);

  if (doc.version === 2) {
    const v2 = doc as PageDocumentV2;
    return migrateV3ToV4({
      version: 3,
      name: v2.name,
      settings: v2.settings,
      panels: v2.panels.map((p) => ({
        ...p,
        layers: p.layers.map(migrateLayerV2),
      })),
    });
  }

  if (doc.version === 1) {
    const v1 = doc as PageDocumentV1;
    const panels: Panel[] = v1.panels.map((p, i) => {
      const layers = i === 0 ? v1.layers.map(migrateLayerV2) : [];
      const activeLayerId =
        i === 0 && layers.length > 0
          ? (layers.some((l) => l.id === v1.activeLayerId)
              ? v1.activeLayerId
              : layers[layers.length - 1]!.id)
          : null;
      return { ...p, layers, activeLayerId };
    });
    return migrateV3ToV4({ version: 3, name: v1.name, settings: v1.settings, panels });
  }

  throw new Error("Unsupported document version");
}

export function isBitmapObjectData(data: LayerObjectData): data is HandDrawObjectData {
  return data.kind === "hand-draw";
}

export function isDrawableLayer(layer: Layer): boolean {
  return layer.object.templateId === "hand-draw";
}

/** @deprecated isDrawableLayer を使用 */
export function isSketchLayer(layer: Layer): boolean {
  return isDrawableLayer(layer);
}

export function isTextEditable(layer: Layer): boolean {
  const k = layer.object.data.kind;
  return k === "text" || k === "figure" || k.startsWith("speech-");
}

export { UI, UI_PAGE, UI_PANEL, UI_OBJECT } from "./terminology.ts";
