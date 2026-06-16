import type { ObjectTextRegion } from "./objectTextRegions.ts";
import type { ObjectTransform } from "../types/index.ts";

/** オブジェクトローカルキャンバスへ回転・左右反転を適用（シェイプ用） */
export function applyObjectVisualTransform(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  transform: Pick<ObjectTransform, "rotation" | "flipX">,
): void {
  const cx = w / 2;
  const cy = h / 2;
  ctx.translate(cx, cy);
  if (transform.flipX) ctx.scale(-1, 1);
  if (transform.rotation !== 0) {
    ctx.rotate((transform.rotation * Math.PI) / 180);
  }
  ctx.translate(-cx, -cy);
}

/** テキスト overlay 用 — 反転はかけず回転のみ（文字を鏡像にしない） */
export function objectTextOverlayTransformStyle(
  transform: Pick<ObjectTransform, "rotation">,
): string {
  return transform.rotation !== 0 ? `rotate(${transform.rotation}deg)` : "";
}

/** 左右反転時、テキスト枠だけオブジェクト内で X ミラー */
export function mirrorTextRegionForFlipX(
  region: ObjectTextRegion,
  objectWidth: number,
  flipX: boolean,
): ObjectTextRegion {
  if (!flipX) return region;
  return {
    ...region,
    x: objectWidth - region.x - region.w,
  };
}
