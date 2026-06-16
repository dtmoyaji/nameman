export interface ObjectContextMenuItem {
  label: string;
  action?: () => void;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
}

/** 選択中オブジェクト専用の右クリックメニュー（コマ一覧メニューとは独立） */
export class ObjectContextMenu {
  private el: HTMLElement;
  private visible = false;

  constructor() {
    this.el = document.createElement("div");
    this.el.className = "object-context-menu";
    this.el.hidden = true;
    document.body.appendChild(this.el);

    document.addEventListener("pointerdown", this.onGlobalPointerDown);
    document.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("blur", this.hide);
    window.addEventListener("scroll", this.hide, true);
  }

  show(clientX: number, clientY: number, items: ObjectContextMenuItem[]): void {
    this.el.innerHTML = "";
    const actionable = items.filter((item) => !item.separator || item.label);
    if (actionable.every((item) => item.separator)) {
      this.hide();
      return;
    }

    for (const item of items) {
      if (item.separator) {
        const sep = document.createElement("div");
        sep.className = "object-context-menu-sep";
        this.el.appendChild(sep);
        continue;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "object-context-menu-item";
      if (item.danger) btn.classList.add("danger");
      if (item.disabled) btn.disabled = true;
      btn.textContent = item.label;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!item.disabled && item.action) item.action();
        this.hide();
      });
      this.el.appendChild(btn);
    }

    this.el.hidden = false;
    this.visible = true;

    const pad = 4;
    const rect = this.el.getBoundingClientRect();
    let x = clientX;
    let y = clientY;
    if (x + rect.width > window.innerWidth - pad) {
      x = window.innerWidth - rect.width - pad;
    }
    if (y + rect.height > window.innerHeight - pad) {
      y = window.innerHeight - rect.height - pad;
    }
    this.el.style.left = `${Math.max(pad, x)}px`;
    this.el.style.top = `${Math.max(pad, y)}px`;
  }

  hide = (): void => {
    if (!this.visible) return;
    this.el.hidden = true;
    this.visible = false;
  };

  private onGlobalPointerDown = (e: PointerEvent): void => {
    if (!this.visible) return;
    if (e.target instanceof Node && this.el.contains(e.target)) return;
    this.hide();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === "Escape") this.hide();
  };
}
