import type {
  HandDrawObjectData,
  Layer,
  LayerObjectData,
  SpeechRoundData,
  SpeechThoughtData,
  SpeechShoutData,
  TextObjectData,
  RectObjectData,
  EllipseObjectData,
  FigureObjectData,
} from "../types/index.ts";
import { applyObjectVisualTransform } from "./objectVisualTransform.ts";

/** ランタイムのみ — bitmap オブジェクトの Image キャッシュ */
const bitmapImages = new WeakMap<LayerObjectData, HTMLImageElement | null>();

export function getBitmapImage(data: HandDrawObjectData): HTMLImageElement | null {
  return bitmapImages.get(data) ?? null;
}

export function loadBitmapObject(
  data: HandDrawObjectData,
  onLoad: () => void,
): void {
  if (!data.bitmap) {
    bitmapImages.set(data, null);
    return;
  }
  if (bitmapImages.get(data)) return;
  const img = new Image();
  if (/^https?:/i.test(data.bitmap)) {
    img.crossOrigin = "anonymous";
  }
  img.onload = () => {
    bitmapImages.set(data, img);
    onLoad();
  };
  img.src = data.bitmap;
}

/** レイヤーオブジェクトをキャンバスに描画（テキストは HTML textarea overlay で表示） */
export function renderObject(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  w: number,
  h: number,
): void {
  const obj = layer.object;
  ctx.clearRect(0, 0, w, h);
  ctx.save();

  applyObjectVisualTransform(ctx, w, h, obj.transform);

  switch (obj.templateId) {
    case "hand-draw":
      renderHandDraw(ctx, obj.data as HandDrawObjectData, w, h);
      break;
    case "speech-round":
      renderSpeechRound(ctx, w, h, (obj.data as SpeechRoundData).tailAngle);
      break;
    case "speech-thought":
      renderSpeechThought(ctx, w, h, (obj.data as SpeechThoughtData).tailAngle);
      break;
    case "speech-shout":
      renderSpeechShout(ctx, w, h, (obj.data as SpeechShoutData).tailAngle);
      break;
    case "text":
      break;
    case "rect":
      renderRect(ctx, obj.data as RectObjectData, w, h);
      break;
    case "ellipse":
      renderEllipse(ctx, obj.data as EllipseObjectData, w, h);
      break;
    case "figure":
      renderFigure(ctx, obj.data as FigureObjectData, w, h);
      break;
  }

  ctx.restore();
}

function renderBitmap(
  ctx: CanvasRenderingContext2D,
  data: HandDrawObjectData,
  w: number,
  h: number,
  showEmptyFrame: boolean,
): void {
  const img = getBitmapImage(data);
  if (img) {
    ctx.drawImage(img, 0, 0, w, h);
    return;
  }
  if (showEmptyFrame) {
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(0,0,0,0.2)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    ctx.setLineDash([]);
  }
}

function renderHandDraw(
  ctx: CanvasRenderingContext2D,
  data: HandDrawObjectData,
  w: number,
  h: number,
): void {
  renderBitmap(ctx, data, w, h, true);
}

function renderSpeechRound(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tailAngle: number,
): void {
  const pad = 4;
  const bodyH = h * 0.82;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(w / 2, bodyH / 2 + pad, w / 2 - pad, bodyH / 2 - pad, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  drawTail(ctx, w / 2, bodyH + pad, tailAngle, 18);
}

function renderSpeechThought(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tailAngle: number,
): void {
  const bodyH = h * 0.78;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";

  traceThoughtCloudOutline(ctx, w, bodyH);
  ctx.fill();
  ctx.stroke();

  const tailBase = thoughtTailAnchor(tailAngle, w * 0.18, bodyH * 0.88);
  const dotRadii = [Math.min(w, h) * 0.045, Math.min(w, h) * 0.032, Math.min(w, h) * 0.022];
  let tx = tailBase.x;
  let ty = tailBase.y;
  for (const r of dotRadii) {
    ctx.beginPath();
    ctx.arc(tx, ty, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    tx -= r * 1.1;
    ty += r * 1.8;
  }
}

function traceThoughtCloudOutline(ctx: CanvasRenderingContext2D, w: number, bodyH: number): void {
  const b = bodyH;
  ctx.beginPath();
  ctx.moveTo(w * 0.20, b * 0.86);
  ctx.bezierCurveTo(w * 0.06, b * 0.76, w * 0.04, b * 0.50, w * 0.16, b * 0.46);
  ctx.bezierCurveTo(w * 0.02, b * 0.30, w * 0.12, b * 0.08, w * 0.30, b * 0.12);
  ctx.bezierCurveTo(w * 0.26, b * 0.02, w * 0.46, b * 0.02, w * 0.50, b * 0.10);
  ctx.bezierCurveTo(w * 0.56, b * 0.02, w * 0.76, b * 0.04, w * 0.74, b * 0.16);
  ctx.bezierCurveTo(w * 0.94, b * 0.12, w * 0.98, b * 0.38, w * 0.84, b * 0.46);
  ctx.bezierCurveTo(w * 0.98, b * 0.58, w * 0.92, b * 0.84, w * 0.68, b * 0.90);
  ctx.bezierCurveTo(w * 0.48, b * 0.98, w * 0.30, b * 0.96, w * 0.20, b * 0.86);
  ctx.closePath();
}

function thoughtTailAnchor(angleDeg: number, defaultX: number, defaultY: number): { x: number; y: number } {
  if (angleDeg === 225) return { x: defaultX, y: defaultY };
  const rad = (angleDeg * Math.PI) / 180;
  const len = 8;
  return {
    x: defaultX + Math.cos(rad) * len,
    y: defaultY + Math.sin(rad) * len,
  };
}

function renderSpeechShout(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tailAngle: number,
): void {
  const cx = w / 2;
  const cy = h * 0.45;
  const spikes = 14;
  const outerR = Math.min(w, h) * 0.42;
  const innerR = outerR * 0.78;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (i * Math.PI) / spikes - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  drawTail(ctx, cx, cy + outerR, tailAngle, 16);
}

function renderRect(ctx: CanvasRenderingContext2D, data: RectObjectData, w: number, h: number): void {
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = data.strokeWidth;
  ctx.strokeRect(data.strokeWidth, data.strokeWidth, w - data.strokeWidth * 2, h - data.strokeWidth * 2);
}

function renderEllipse(ctx: CanvasRenderingContext2D, data: EllipseObjectData, w: number, h: number): void {
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = data.strokeWidth;
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w / 2 - data.strokeWidth, h / 2 - data.strokeWidth, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/** 参照画像（5f0492a5）エッジトレース — 胴体左輪郭 */
const FIGURE_BODY_LEFT: ReadonlyArray<readonly [number, number]> = [
  [0.265, 0.358],
  [0.143, 0.414],
  [0.056, 0.473],
  [0.026, 0.53],
  [0.01, 0.589],
  [0, 0.648],
  [0, 0.704],
  [0, 0.763],
  [0, 0.823],
  [0.005, 0.879],
  [0.01, 0.938],
  [0.015, 0.997],
];
/** 参照画像（5f0492a5）エッジトレース — 胴体右輪郭 */
const FIGURE_BODY_RIGHT: ReadonlyArray<readonly [number, number]> = [
  [0.704, 0.358],
  [0.847, 0.414],
  [0.913, 0.473],
  [0.939, 0.53],
  [0.959, 0.589],
  [0.969, 0.648],
  [0.98, 0.704],
  [0.985, 0.763],
  [0.985, 0.823],
  [0.99, 0.879],
  [0.99, 0.938],
  [0.995, 0.997],
];

function renderFigure(ctx: CanvasRenderingContext2D, data: FigureObjectData, w: number, h: number): void {
  ctx.strokeStyle = "#1a1a1a";
  ctx.fillStyle = "#fff";
  ctx.lineWidth = data.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const cx = w * 0.5;
  const headR = w * 0.36;
  const headCy = headR + h * 0.015;

  const [leftShoulderX, shoulderY] = FIGURE_BODY_LEFT[0];

  // 胴体: 白塗り + 線
  ctx.beginPath();
  ctx.moveTo(FIGURE_BODY_LEFT[0][0] * w, FIGURE_BODY_LEFT[0][1] * h);
  for (let i = 1; i < FIGURE_BODY_LEFT.length; i++) {
    const [nx, ny] = FIGURE_BODY_LEFT[i];
    ctx.lineTo(nx * w, ny * h);
  }
  ctx.lineTo(FIGURE_BODY_RIGHT[FIGURE_BODY_RIGHT.length - 1][0] * w, FIGURE_BODY_RIGHT[FIGURE_BODY_RIGHT.length - 1][1] * h);
  for (let i = FIGURE_BODY_RIGHT.length - 2; i >= 0; i--) {
    const [nx, ny] = FIGURE_BODY_RIGHT[i];
    ctx.lineTo(nx * w, ny * h);
  }
  ctx.quadraticCurveTo(cx, shoulderY * h - h * 0.025, leftShoulderX * w, shoulderY * h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 頭: 白塗り + 線（最前面）
  ctx.beginPath();
  ctx.arc(cx, headCy, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

}

function drawTail(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angleDeg: number,
  len: number,
): void {
  const rad = (angleDeg * Math.PI) / 180;
  const tx = cx + Math.cos(rad) * len;
  const ty = cy + Math.sin(rad) * len;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 6, cy);
  ctx.lineTo(tx, ty);
  ctx.lineTo(cx + 6, cy);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}
