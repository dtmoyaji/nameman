import type { ObjectTemplateId } from "../types/index.ts";

export interface ObjectTextRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  fontWeight?: number;
}

/** オブジェクトローカル座標（レイヤーキャンバス px）でのテキスト枠 */
export function objectTextRegion(
  templateId: ObjectTemplateId,
  w: number,
  h: number,
): ObjectTextRegion | null {
  switch (templateId) {
    case "speech-round": {
      const pad = 4;
      const bodyH = h * 0.82;
      return { x: pad, y: pad, w: w - pad * 2, h: bodyH };
    }
    case "speech-thought": {
      const bodyH = h * 0.78;
      return {
        x: w * 0.14,
        y: bodyH * 0.14,
        w: w * 0.72,
        h: bodyH * 0.68,
      };
    }
    case "speech-shout": {
      const outerR = Math.min(w, h) * 0.42;
      const textBox = outerR * 1.6;
      const cx = w / 2;
      const cy = h * 0.45;
      return {
        x: cx - textBox / 2,
        y: cy - textBox / 2,
        w: textBox,
        h: textBox,
        fontWeight: 700,
      };
    }
    case "text":
      return { x: 0, y: 0, w, h };
    case "figure": {
      const cx = w * 0.5;
      const headR = w * 0.36;
      const headCy = headR + h * 0.015;
      const pad = headR * 0.38;
      return {
        x: cx - headR + pad,
        y: headCy - headR + pad,
        w: headR * 2 - pad * 2,
        h: headR * 2 - pad * 2,
        fontWeight: 700,
      };
    }
    default:
      return null;
  }
}
