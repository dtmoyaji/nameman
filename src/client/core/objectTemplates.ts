import type { LayerObject, ObjectTemplateId, ObjectTransform } from "../types/index.ts";

export interface ObjectTemplate {
  id: ObjectTemplateId;
  label: string;
  icon: string;
  /** 新規配置時のデフォルト transform（省略時は中央） */
  defaultTransform?: Partial<ObjectTransform>;
}

export const OBJECT_TEMPLATES: ObjectTemplate[] = [
  { id: "hand-draw", label: "手書き", icon: "✍", defaultTransform: { x: 0.15, y: 0.15, w: 0.5, h: 0.35 } },
  { id: "speech-round", label: "丸フキダシ", icon: "💬", defaultTransform: { x: 0.08, y: 0.05, w: 0.55, h: 0.22 } },
  { id: "speech-thought", label: "思考", icon: "💭", defaultTransform: { x: 0.08, y: 0.05, w: 0.52, h: 0.28 } },
  { id: "speech-shout", label: "叫び", icon: "❗", defaultTransform: { x: 0.05, y: 0.04, w: 0.6, h: 0.24 } },
  { id: "text", label: "テキスト", icon: "T", defaultTransform: { x: 0.1, y: 0.4, w: 0.5, h: 0.12 } },
  { id: "figure", label: "人物", icon: "人", defaultTransform: { x: 0.35, y: 0.08, w: 0.3, h: 0.55 } },
  { id: "rect", label: "矩形", icon: "▭", defaultTransform: { x: 0.15, y: 0.15, w: 0.5, h: 0.35 } },
  { id: "ellipse", label: "楕円", icon: "○", defaultTransform: { x: 0.15, y: 0.15, w: 0.5, h: 0.35 } },
];

export function getObjectTemplate(id: ObjectTemplateId): ObjectTemplate {
  return OBJECT_TEMPLATES.find((t) => t.id === id)!;
}

export function defaultTransformFor(templateId: ObjectTemplateId): ObjectTransform {
  const tpl = getObjectTemplate(templateId);
  const d = tpl.defaultTransform ?? { x: 0.25, y: 0.25, w: 0.5, h: 0.3 };
  return {
    x: d.x ?? 0.25,
    y: d.y ?? 0.25,
    w: d.w ?? 0.5,
    h: d.h ?? 0.3,
    rotation: d.rotation ?? 0,
    flipX: d.flipX ?? false,
  };
}
