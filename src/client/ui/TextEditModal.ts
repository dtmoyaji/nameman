import {
  TEXT_FONT_SIZE_PT_MAX,
  TEXT_FONT_SIZE_PT_MIN,
  clampTextFontSizePt,
  textFontSizePtToPx,
} from "../types/index.ts";
import { textFontFamily } from "../core/textFonts.ts";

export interface TextEditResult {
  text: string;
  /** pt */
  fontSize: number;
}

export interface TextEditModalOptions {
  text: string;
  /** pt */
  fontSize: number;
  /** ページの縦書き設定 — 入力欄の組字方向に反映 */
  vertical?: boolean;
  onConfirm: (result: TextEditResult) => void;
  onCancel?: () => void;
}

export class TextEditModal {
  private backdrop: HTMLElement;
  private dialog: HTMLElement;
  private textarea: HTMLTextAreaElement;
  private fontSizeInput: HTMLInputElement;
  private fontSizeRange: HTMLInputElement;
  private vertical = false;
  private onConfirm: ((result: TextEditResult) => void) | null = null;
  private onCancel: (() => void) | null = null;
  private keyHandler = (e: KeyboardEvent) => this.onKeyDown(e);

  constructor() {
    this.backdrop = document.createElement("div");
    this.backdrop.className = "text-edit-modal-backdrop";
    this.backdrop.hidden = true;

    this.dialog = document.createElement("div");
    this.dialog.className = "text-edit-modal";
    this.dialog.innerHTML = `
      <h3 class="text-edit-modal-title">テキスト編集</h3>
      <label class="text-edit-modal-size">
        <span class="text-edit-modal-size-label">文字サイズ</span>
        <input type="range" class="text-edit-modal-size-range" min="${TEXT_FONT_SIZE_PT_MIN}" max="${TEXT_FONT_SIZE_PT_MAX}" step="1" />
        <input type="number" class="text-edit-modal-size-input" min="${TEXT_FONT_SIZE_PT_MIN}" max="${TEXT_FONT_SIZE_PT_MAX}" step="1" />
        <span class="text-edit-modal-size-unit">pt</span>
      </label>
      <textarea class="text-edit-modal-input" spellcheck="false"></textarea>
      <div class="text-edit-modal-actions">
        <button type="button" class="text-edit-modal-btn" data-action="cancel">キャンセル</button>
        <button type="button" class="text-edit-modal-btn primary" data-action="confirm">OK</button>
      </div>
    `;

    this.textarea = this.dialog.querySelector(".text-edit-modal-input") as HTMLTextAreaElement;
    this.fontSizeInput = this.dialog.querySelector(".text-edit-modal-size-input") as HTMLInputElement;
    this.fontSizeRange = this.dialog.querySelector(".text-edit-modal-size-range") as HTMLInputElement;

    this.fontSizeRange.addEventListener("input", () => {
      this.fontSizeInput.value = this.fontSizeRange.value;
      this.syncTextareaFontSize();
    });
    this.fontSizeInput.addEventListener("input", () => {
      const size = clampTextFontSizePt(Number(this.fontSizeInput.value) || TEXT_FONT_SIZE_PT_MIN);
      this.fontSizeInput.value = String(size);
      this.fontSizeRange.value = String(size);
      this.syncTextareaFontSize();
    });

    this.backdrop.appendChild(this.dialog);
    document.body.appendChild(this.backdrop);

    this.backdrop.addEventListener("click", (e) => {
      if (e.target === this.backdrop) this.cancel();
    });
    this.dialog.querySelector('[data-action="cancel"]')!.addEventListener("click", () => this.cancel());
    this.dialog.querySelector('[data-action="confirm"]')!.addEventListener("click", () => this.confirm());
  }

  show(options: TextEditModalOptions): void {
    this.onConfirm = options.onConfirm;
    this.onCancel = options.onCancel ?? null;

    const fontSize = clampTextFontSizePt(options.fontSize);
    this.vertical = options.vertical === true;
    this.textarea.value = options.text;
    this.textarea.classList.toggle("vertical", this.vertical);
    this.fontSizeInput.value = String(fontSize);
    this.fontSizeRange.value = String(fontSize);
    this.syncTextareaFontSize();

    this.backdrop.hidden = false;
    document.addEventListener("keydown", this.keyHandler);

    requestAnimationFrame(() => {
      this.textarea.focus();
      this.textarea.select();
    });
  }

  hide(): void {
    this.backdrop.hidden = true;
    document.removeEventListener("keydown", this.keyHandler);
    this.onConfirm = null;
    this.onCancel = null;
  }

  private confirm(): void {
    const result: TextEditResult = {
      text: this.textarea.value,
      fontSize: clampTextFontSizePt(Number(this.fontSizeInput.value) || TEXT_FONT_SIZE_PT_MIN),
    };
    const fn = this.onConfirm;
    this.hide();
    fn?.(result);
  }

  private cancel(): void {
    const fn = this.onCancel;
    this.hide();
    fn?.();
  }

  private syncTextareaFontSize(): void {
    const fontSizePt = clampTextFontSizePt(Number(this.fontSizeInput.value) || TEXT_FONT_SIZE_PT_MIN);
    const writing = this.vertical ? "vertical" : "horizontal";
    this.textarea.style.fontSize = `${textFontSizePtToPx(fontSizePt)}px`;
    this.textarea.style.fontWeight = "400";
    this.textarea.style.fontFamily = textFontFamily(writing);
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      e.preventDefault();
      this.cancel();
      return;
    }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      this.confirm();
    }
  }
}
