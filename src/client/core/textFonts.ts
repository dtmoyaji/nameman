import { getEmbeddedFontCss } from "../export/fontEmbed.ts";
import type { TextWritingMode } from "../types/index.ts";

/** CSS 用フォントスタック */
export const FONT_VERTICAL =
  '"Noto Serif JP", "Yu Mincho", "YuMincho", "Hiragino Mincho ProN", "MS Mincho", serif';

export const FONT_HORIZONTAL =
  '"Noto Sans JP", "Yu Gothic UI", "YuGothic", "Hiragino Sans", "Meiryo", sans-serif';

const WEB_FONT_VERTICAL = "Noto Serif JP";
const WEB_FONT_HORIZONTAL = "Noto Sans JP";

export function textFontFamily(writing: TextWritingMode): string {
  return writing === "vertical" ? FONT_VERTICAL : FONT_HORIZONTAL;
}

let fontsReadyPromise: Promise<void> | null = null;

/** Web フォント読み込み — 完了後にレイヤーを再描画すること */
export function preloadTextFonts(): Promise<void> {
  if (!fontsReadyPromise) {
    fontsReadyPromise = loadTextFonts();
  }
  return fontsReadyPromise;
}

async function loadTextFonts(): Promise<void> {
  if (!document.fonts?.load) {
    await getEmbeddedFontCss();
    return;
  }
  const specs = [
    `400 16px "${WEB_FONT_VERTICAL}"`,
    `700 16px "${WEB_FONT_VERTICAL}"`,
    `400 16px "${WEB_FONT_HORIZONTAL}"`,
    `700 16px "${WEB_FONT_HORIZONTAL}"`,
  ];
  await Promise.allSettled(specs.map((spec) => document.fonts.load(spec)));
  await document.fonts.ready;
  await getEmbeddedFontCss();
}
