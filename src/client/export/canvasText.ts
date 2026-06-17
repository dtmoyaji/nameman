import { textFontFamily } from "../core/textFonts.ts";
import type { BubbleTextStyleOptions } from "../ui/bubbleTextStyle.ts";
import type { ObjectTextRegion } from "../canvas/objectTextRegions.ts";
import type { TextWritingMode } from "../types/index.ts";
import { getEmbeddedFontCss } from "./fontEmbed.ts";

const XHTML_NS = "http://www.w3.org/1999/xhtml";

function inlineBubbleTextStyle(
  el: HTMLElement,
  opts: BubbleTextStyleOptions,
): void {
  const vertical = opts.writing === "vertical";
  Object.assign(el.style, {
    padding: "0",
    margin: "0",
    border: "none",
    background: "transparent",
    color: "#1a1a1a",
    lineHeight: "1.5",
    overflow: "hidden",
    resize: "none",
    outline: "none",
    boxSizing: "border-box",
    textAlign: "center",
    maxWidth: "100%",
    maxHeight: "100%",
    width: "auto",
    height: "auto",
    whiteSpace: "pre-wrap",
    fontFamily: textFontFamily(opts.writing),
    fontSize: `${opts.fontSize}px`,
    fontWeight: String(opts.fontWeight ?? 400),
    ...(vertical
      ? { writingMode: "vertical-rl", textOrientation: "mixed" }
      : {}),
  });
}

export async function drawTextInRegion(
  ctx: CanvasRenderingContext2D,
  text: string,
  region: ObjectTextRegion,
  fontSize: number,
  writing: TextWritingMode,
): Promise<void> {
  if (!text) return;

  const weight = region.fontWeight ?? 400;
  const w = Math.max(1, Math.round(region.w));
  const h = Math.max(1, Math.round(region.h));
  const styleOpts: BubbleTextStyleOptions = { fontSize, writing, fontWeight: weight };

  const raster = await rasterizeBubbleText(text, styleOpts, w, h);
  ctx.drawImage(raster, region.x, region.y, region.w, region.h);
}

/** 画面上の吹き出し overlay と同じ CSS でラスタ化 */
async function rasterizeBubbleText(
  text: string,
  opts: BubbleTextStyleOptions,
  width: number,
  height: number,
): Promise<HTMLCanvasElement> {
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;left:-10000px;top:0;visibility:hidden;overflow:hidden;pointer-events:none;";
  host.style.width = `${width}px`;
  host.style.height = `${height}px`;

  const regionEl = document.createElement("div");
  Object.assign(regionEl.style, {
    position: "relative",
    width: "100%",
    height: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    pointerEvents: "none",
  });

  const textEl = document.createElement("div");
  inlineBubbleTextStyle(textEl, opts);
  textEl.textContent = text.replace(/\r\n?/g, "\n");

  regionEl.appendChild(textEl);
  host.appendChild(regionEl);
  document.body.appendChild(host);

  try {
    await document.fonts.ready;
    textEl.style.width = `${textEl.offsetWidth}px`;
    textEl.style.height = `${textEl.offsetHeight}px`;

    const root = host.cloneNode(true) as HTMLDivElement;
    root.setAttribute("xmlns", XHTML_NS);
    root.style.visibility = "visible";
    root.style.position = "static";
    root.style.left = "";
    root.style.top = "";

    const fontCss = await getEmbeddedFontCss();
    const canvas = await rasterizeElementToCanvas(root, width, height, fontCss);
    assertCanvasExportable(canvas);
    return canvas;
  } finally {
    host.remove();
  }
}

function assertCanvasExportable(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  try {
    ctx.getImageData(0, 0, 1, 1);
  } catch {
    throw new Error("Text raster produced a tainted canvas");
  }
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to rasterize text"));
    img.src = url;
  });
}

async function rasterizeElementToCanvas(
  root: HTMLElement,
  width: number,
  height: number,
  fontCss: string,
): Promise<HTMLCanvasElement> {
  const w = Math.max(1, Math.ceil(width));
  const h = Math.max(1, Math.ceil(height));

  const html = new XMLSerializer().serializeToString(root);
  const svg =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
    `<defs><style><![CDATA[${fontCss}]]></style></defs>` +
    `<foreignObject width="100%" height="100%">${html}</foreignObject>` +
    `</svg>`;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");

  const img = await loadImage(svgToDataUrl(svg));
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}
