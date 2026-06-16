export class PdfExportOverlay {
  private el: HTMLElement;
  private textEl: HTMLElement;

  constructor() {
    this.el = document.createElement("div");
    this.el.className = "pdf-export-overlay";
    this.el.hidden = true;
    this.textEl = document.createElement("p");
    this.textEl.className = "pdf-export-overlay-text";
    this.el.appendChild(this.textEl);
    document.body.appendChild(this.el);
  }

  show(current = 1, total = 1): void {
    this.setProgress(current, total);
    this.el.hidden = false;
  }

  setProgress(current: number, total: number): void {
    this.textEl.textContent =
      total <= 1
        ? "PDFレンダリング中"
        : `PDFレンダリング中 — ${current} / ${total}`;
  }

  hide(): void {
    this.el.hidden = true;
  }
}
