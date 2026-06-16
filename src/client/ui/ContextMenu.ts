export interface ContextMenuItem {
  label: string;
  action?: () => void;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  children?: ContextMenuItem[];
}

export class ContextMenu {
  private el: HTMLElement;
  private visible = false;

  constructor() {
    this.el = document.createElement("div");
    this.el.className = "context-menu";
    this.el.hidden = true;
    document.body.appendChild(this.el);

    document.addEventListener("pointerdown", this.onGlobalPointerDown);
    document.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("blur", this.hide);
    window.addEventListener("scroll", this.hide, true);
  }

  show(clientX: number, clientY: number, items: ContextMenuItem[]): void {
    this.el.innerHTML = "";
    if (!this.hasActionableItems(items)) {
      this.hide();
      return;
    }

    for (const item of items) {
      this.renderItem(item, this.el);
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

    this.positionSubmenus();
  }

  hide = (): void => {
    if (!this.visible) return;
    this.el.hidden = true;
    this.visible = false;
  };

  private hasActionableItems(items: ContextMenuItem[]): boolean {
    for (const item of items) {
      if (item.separator) continue;
      if (item.children?.length) {
        if (this.hasActionableItems(item.children)) return true;
        continue;
      }
      return true;
    }
    return false;
  }

  private renderItem(item: ContextMenuItem, container: HTMLElement): void {
    if (item.separator) {
      const sep = document.createElement("div");
      sep.className = "context-menu-sep";
      container.appendChild(sep);
      return;
    }

    if (item.children?.length) {
      const row = document.createElement("div");
      row.className = "context-menu-submenu";

      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "context-menu-item context-menu-submenu-trigger";
      if (item.disabled) trigger.disabled = true;
      trigger.innerHTML = `<span>${item.label}</span><span class="context-menu-submenu-arrow">›</span>`;

      const flyout = document.createElement("div");
      flyout.className = "context-menu-submenu-flyout";
      for (const child of item.children) {
        this.renderItem(child, flyout);
      }

      row.appendChild(trigger);
      row.appendChild(flyout);
      container.appendChild(row);
      return;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "context-menu-item";
    if (item.danger) btn.classList.add("danger");
    if (item.disabled) btn.disabled = true;
    btn.textContent = item.label;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!item.disabled && item.action) item.action();
      this.hide();
    });
    container.appendChild(btn);
  }

  private positionSubmenus(): void {
    const pad = 4;
    for (const flyout of this.el.querySelectorAll(".context-menu-submenu-flyout")) {
      const el = flyout as HTMLElement;
      el.classList.remove("flip-x");
      const rect = el.getBoundingClientRect();
      if (rect.right > window.innerWidth - pad) {
        el.classList.add("flip-x");
      }
      const flipped = el.getBoundingClientRect();
      if (flipped.top < pad) {
        el.style.top = `${pad - flipped.top}px`;
      }
    }
  }

  private onGlobalPointerDown = (e: PointerEvent): void => {
    if (!this.visible) return;
    if (e.target instanceof Node && this.el.contains(e.target)) return;
    this.hide();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === "Escape") this.hide();
  };
}
