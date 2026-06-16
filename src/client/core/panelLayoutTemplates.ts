import type { Rect } from "../types/index.ts";
import { createId } from "../types/index.ts";

export interface PanelLayoutTemplate {
  id: string;
  name: string;
  panels: Rect[];
}

const STORAGE_KEY = "nameman-panel-layout-templates";

export function listPanelLayoutTemplates(): PanelLayoutTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PanelLayoutTemplate[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t) =>
        t &&
        typeof t.id === "string" &&
        typeof t.name === "string" &&
        Array.isArray(t.panels) &&
        t.panels.length > 0,
    );
  } catch {
    return [];
  }
}

function persistTemplates(templates: PanelLayoutTemplate[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
}

export function savePanelLayoutTemplate(name: string, panels: Rect[]): PanelLayoutTemplate {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("名前を入力してください");
  if (panels.length === 0) throw new Error("コマがありません");

  const template: PanelLayoutTemplate = {
    id: createId(),
    name: trimmed,
    panels: panels.map((r) => ({ ...r })),
  };

  const templates = listPanelLayoutTemplates();
  templates.push(template);
  persistTemplates(templates);
  return template;
}

export function deletePanelLayoutTemplate(id: string): void {
  persistTemplates(listPanelLayoutTemplates().filter((t) => t.id !== id));
}

/** プレビュー用 SVG（viewBox 0 0 100 140） */
export function panelLayoutPreviewSvg(panels: Rect[]): string {
  const rects = panels
    .map(
      (p) =>
        `<rect x="${(p.x * 100).toFixed(2)}" y="${(p.y * 140).toFixed(2)}" width="${(p.w * 100).toFixed(2)}" height="${(p.h * 140).toFixed(2)}" rx="1" fill="none" stroke="currentColor" stroke-width="2"/>`,
    )
    .join("");
  return `<svg viewBox="0 0 100 140" aria-hidden="true">${rects}</svg>`;
}
