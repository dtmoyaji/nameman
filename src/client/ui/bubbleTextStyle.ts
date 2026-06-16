import type { TextWritingMode } from "../types/index.ts";
import { textFontFamily } from "../core/textFonts.ts";

export interface BubbleTextStyleOptions {
  fontSize: number;
  writing: TextWritingMode;
  fontWeight?: number | string;
}

let measureEl: HTMLTextAreaElement | null = null;

function getMeasureEl(): HTMLTextAreaElement {
  if (!measureEl) {
    measureEl = document.createElement("textarea");
    measureEl.className = "bubble-text-area";
    measureEl.readOnly = true;
    measureEl.rows = 1;
    measureEl.style.position = "fixed";
    measureEl.style.left = "-10000px";
    measureEl.style.top = "0";
    measureEl.style.visibility = "hidden";
    measureEl.style.pointerEvents = "none";
    document.body.appendChild(measureEl);
  }
  return measureEl;
}

/** 吹き出し overlay 専用 — モーダルとは別定義 */
export function applyBubbleTextStyle(
  el: HTMLTextAreaElement,
  opts: BubbleTextStyleOptions,
): void {
  const vertical = opts.writing === "vertical";
  el.classList.toggle("vertical", vertical);
  el.style.fontSize = `${opts.fontSize}px`;
  el.style.fontWeight = String(opts.fontWeight ?? 400);
  el.style.fontFamily = textFontFamily(opts.writing);
}

/** overlay と同じ CSS でテキストブロックサイズを測定 */
export function measureBubbleTextBlock(
  text: string,
  opts: BubbleTextStyleOptions,
): { width: number; height: number } {
  const el = getMeasureEl();
  applyBubbleTextStyle(el, opts);
  el.value = text;
  return { width: el.offsetWidth, height: el.offsetHeight };
}
