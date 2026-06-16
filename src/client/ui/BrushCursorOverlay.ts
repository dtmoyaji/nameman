export interface BrushPreviewState {
  x: number;
  y: number;
  diameter: number;
  eraser: boolean;
}

export class BrushCursorOverlay {
  private readonly el: HTMLDivElement;

  constructor(container: HTMLElement) {
    this.el = document.createElement("div");
    this.el.className = "brush-cursor-overlay";
    this.el.hidden = true;
    container.appendChild(this.el);
  }

  update(state: BrushPreviewState | null): void {
    if (!state || state.diameter < 1) {
      this.el.hidden = true;
      return;
    }

    const r = state.diameter / 2;
    this.el.hidden = false;
    this.el.style.left = `${state.x - r}px`;
    this.el.style.top = `${state.y - r}px`;
    this.el.style.width = `${state.diameter}px`;
    this.el.style.height = `${state.diameter}px`;
    this.el.classList.toggle("eraser", state.eraser);
  }
}
