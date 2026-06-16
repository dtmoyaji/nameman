import { measureBubbleTextBlock } from "../ui/bubbleTextStyle.ts";
import { textFontFamily } from "../core/textFonts.ts";
import type { ObjectTextRegion } from "../canvas/objectTextRegions.ts";
import type { TextWritingMode } from "../types/index.ts";

export function drawTextInRegion(
  ctx: CanvasRenderingContext2D,
  text: string,
  region: ObjectTextRegion,
  fontSize: number,
  writing: TextWritingMode,
): void {
  if (!text) return;

  const weight = region.fontWeight ?? 400;
  ctx.fillStyle = "#1a1a1a";
  ctx.font = `${weight} ${fontSize}px ${textFontFamily(writing)}`;

  const styleOpts = { fontSize, writing, fontWeight: weight };
  const block = measureBubbleTextBlock(text, styleOpts);
  const blockLeft = region.x + (region.w - block.width) / 2;
  const blockTop = region.y + (region.h - block.height) / 2;

  if (writing === "vertical") {
    drawVerticalText(ctx, text, blockLeft, blockTop, block.width, block.height);
  } else {
    drawHorizontalText(ctx, text, blockLeft, blockTop, block.width, block.height);
  }
}

function drawHorizontalText(
  ctx: CanvasRenderingContext2D,
  text: string,
  blockLeft: number,
  blockTop: number,
  blockW: number,
  blockH: number,
): void {
  const lines = text.split("\n");
  if (lines.length === 0) return;

  const lineHeight = blockH / lines.length;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let i = 0; i < lines.length; i++) {
    const y = blockTop + i * lineHeight + lineHeight / 2;
    ctx.fillText(lines[i]!, blockLeft + blockW / 2, y);
  }
}

function drawVerticalText(
  ctx: CanvasRenderingContext2D,
  text: string,
  blockLeft: number,
  blockTop: number,
  blockW: number,
  blockH: number,
): void {
  const paragraphs = text.split("\n");
  if (paragraphs.length === 0) return;

  const columnWidth = blockW / paragraphs.length;
  const maxLen = Math.max(...paragraphs.map((p) => [...p].length), 1);
  const lineHeight = blockH / maxLen;

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let col = 0; col < paragraphs.length; col++) {
    const chars = [...paragraphs[col]!];
    const colCenterX = blockLeft + blockW - (col + 0.5) * columnWidth;
    for (let row = 0; row < chars.length; row++) {
      const y = blockTop + row * lineHeight + lineHeight / 2;
      ctx.fillText(chars[row]!, colCenterX, y);
    }
  }
}
