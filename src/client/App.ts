import { DocumentStore } from "./core/DocumentStore.ts";
import { exportDocumentToPdf } from "./export/documentPdf.ts";
import { copyPageImageToClipboard } from "./export/copyPageImage.ts";
import { preloadTextFonts } from "./core/textFonts.ts";
import { findMergeablePanelPartners } from "./core/panelLayouts.ts";
import {
  deletePanelLayoutTemplate,
  listPanelLayoutTemplates,
  panelLayoutPreviewSvg,
  savePanelLayoutTemplate,
  type PanelLayoutTemplate,
} from "./core/panelLayoutTemplates.ts";
import { OBJECT_TEMPLATES } from "./core/objectTemplates.ts";
import { CanvasRenderer } from "./canvas/CanvasRenderer.ts";
import { InputHandler } from "./canvas/InputHandler.ts";
import { LayerCanvasManager } from "./canvas/LayerCanvasManager.ts";
import { ContextMenu, type ContextMenuItem } from "./ui/ContextMenu.ts";
import { ObjectContextMenu, type ObjectContextMenuItem } from "./ui/ObjectContextMenu.ts";
import { TextEditModal } from "./ui/TextEditModal.ts";
import { TextOverlayManager } from "./ui/TextOverlayManager.ts";
import { BrushCursorOverlay } from "./ui/BrushCursorOverlay.ts";
import { PageThumbnailManager } from "./ui/PageThumbnailManager.ts";
import { PdfExportOverlay } from "./ui/PdfExportOverlay.ts";
import type { Layer, Panel, Tool } from "./types/index.ts";
import { DEFAULT_TEXT_FONT_SIZE_PT, createDefaultDocument, getLayerFontSize, isDrawableLayer, isTextEditable, PAGE_PRESETS, TEXT_FONT_SIZE_PT_MAX, TEXT_FONT_SIZE_PT_MIN, clampTextFontSizePt, textFontSizePtToPx, textFontSizePxToPt, UI_OBJECT, UI_PAGE, UI_PANEL } from "./types/index.ts";

const SPLIT_TOOLS: { direction: "horizontal" | "vertical"; label: string; icon: string }[] = [
  { direction: "horizontal", label: "横分割", icon: "☰" },
  { direction: "vertical", label: "縦分割", icon: "☷" },
];

const DRAW_TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: "pen", label: "ペン", icon: "✏" },
  { id: "eraser", label: "消しゴム", icon: "◻" },
  { id: "select", label: "選択", icon: "↖" },
  { id: "object-move", label: "移動", icon: "✥" },
];

export class App {
  private store!: DocumentStore;
  private layerManager = new LayerCanvasManager();
  private renderer!: CanvasRenderer;
  private input!: InputHandler;
  private viewport = { scale: 1, offsetX: 0, offsetY: 0 };
  private container!: HTMLElement;
  private canvasEl!: HTMLCanvasElement;
  private activeTool: Tool = "pen";
  private contextMenu = new ContextMenu();
  private objectContextMenu = new ObjectContextMenu();
  private textEditModal = new TextEditModal();
  private textOverlay!: TextOverlayManager;
  private brushCursor!: BrushCursorOverlay;
  private fileInput!: HTMLInputElement;
  private pageThumbnails = new PageThumbnailManager();
  private pdfExportOverlay = new PdfExportOverlay();

  mount(root: HTMLElement): void {
    this.store = new DocumentStore(createDefaultDocument());
    root.innerHTML = this.template();
    this.container = root.querySelector(".canvas-area")!;
    this.canvasEl = root.querySelector("#main-canvas") as HTMLCanvasElement;
    this.renderer = new CanvasRenderer(this.canvasEl);
    this.textOverlay = new TextOverlayManager(this.container, {
      onTextChange: (panelId, layerId, text) => {
        this.store.updateObjectText(panelId, layerId, text);
      },
      onTextEditRequest: (panelId, layerId, text) => {
        this.editLayerText(panelId, layerId, text);
      },
    });
    this.brushCursor = new BrushCursorOverlay(this.container);
    this.input = new InputHandler(
      this.renderer,
      this.store,
      () => this.layerManager.getMap(),
      () => this.viewport,
    );

    this.bindUI(root);
    this.bindContextMenu();
    this.store.subscribe(() => this.refresh());
    this.input.onChange = () => this.render();
    this.input.onCursorChange = () => this.updateCanvasCursor();
    this.input.onBrushPreviewChange = () => this.updateBrushCursor();
    this.input.onEnterObjectMoveMode = () => this.setTool("object-move");
    this.input.onTextEditRequest = (panelId, layerId, currentText) => {
      this.editLayerText(panelId, layerId, currentText);
    };
    this.layerManager.setOnBitmapLoad(() => this.render());

    this.handleResize();
    window.addEventListener("resize", () => this.handleResize());
    this.refresh();
    void preloadTextFonts().then(() => this.refresh());
  }

  private template(): string {
    return `
      <div class="app">
        <header class="header">
          <div class="logo">nameman</div>
          <span class="subtitle">漫画ネーム</span>
          <div class="header-actions"></div>
        </header>
        <div class="workspace">
          <aside class="sidebar left" id="sidebar-left">
            <section class="panel-section page-info">
              <h3>${UI_PAGE.page}</h3>
              <div class="page-file-actions">
                <button type="button" id="btn-save">${UI_PAGE.save}</button>
                <button type="button" id="btn-load">${UI_PAGE.load}</button>
                <button type="button" id="btn-pdf">${UI_PAGE.pdf}</button>
                <button type="button" id="btn-copy-page" class="page-icon-btn" title="${UI_PAGE.copyImage}" aria-label="${UI_PAGE.copyImage}">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <rect x="8" y="2" width="12" height="16" rx="1.5" />
                    <path d="M4 6h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6z" />
                  </svg>
                </button>
                <input type="file" id="file-input" accept=".json" hidden />
              </div>
              <ul class="page-list" id="page-list"></ul>
              <div class="page-actions tool-grid">
                <button type="button" id="btn-page-add">${UI_PAGE.add}</button>
                <button type="button" id="btn-page-insert">${UI_PAGE.insert}</button>
                <button type="button" id="btn-page-up">▲</button>
                <button type="button" id="btn-page-down">▼</button>
                <button type="button" id="btn-page-delete">${UI_PAGE.delete}</button>
              </div>
              <div class="orientation-toggle" id="page-size-toggle">
                <button type="button" class="orientation-btn" data-page-size="a4">A4</button>
                <button type="button" class="orientation-btn" data-page-size="b4">B4</button>
              </div>
              <div class="orientation-toggle" id="orientation-toggle">
                <button type="button" class="orientation-btn" data-orientation="portrait">ポートレート</button>
                <button type="button" class="orientation-btn" data-orientation="landscape">ランドスケープ</button>
              </div>
              <p class="info-text" id="page-size-info"></p>
              <div class="orientation-toggle" id="text-writing-toggle">
                <button type="button" class="orientation-btn" data-text-writing="vertical">縦書き</button>
                <button type="button" class="orientation-btn" data-text-writing="horizontal">横書き</button>
              </div>
              <div class="object-setting-block">
                <span class="object-setting-label">文字サイズ</span>
                <div class="object-setting-row">
                  <input type="range" id="page-text-size" min="${TEXT_FONT_SIZE_PT_MIN}" max="${TEXT_FONT_SIZE_PT_MAX}" step="1" />
                  <div class="setting-number-wrap">
                    <input type="number" id="page-text-size-num" min="${TEXT_FONT_SIZE_PT_MIN}" max="${TEXT_FONT_SIZE_PT_MAX}" step="1" />
                    <span class="setting-unit">pt</span>
                  </div>
                </div>
              </div>
            </section>
          </aside>
          <main class="canvas-area">
            <canvas id="main-canvas"></canvas>
          </main>
          <aside class="sidebar right">
            <section class="panel-section">
              <h3>コマ割り <span class="panel-badge" id="split-panel-badge"></span></h3>
              <div class="split-tools" id="split-tools"></div>
              <div class="panel-layout-grid" id="panel-layout-grid"></div>
              <button type="button" class="panel-layout-save" id="btn-save-panel-layout">配置を保存</button>
            </section>
            <section class="panel-section">
              <h3>描画</h3>
              <div class="tool-grid" id="draw-tool-grid"></div>
              <div class="brush-settings" id="brush-settings">
                <label>サイズ <input type="range" id="brush-size" min="1" max="20" value="3" /></label>
                <label>色 <input type="color" id="brush-color" value="#1a1a1a" /></label>
              </div>
            </section>
            <section class="panel-section">
              <h3>オブジェクトを追加</h3>
              <div class="object-template-grid" id="object-templates"></div>
            </section>
            <section class="panel-section">
              <h3>オブジェクト <span class="panel-badge" id="object-panel-badge"></span></h3>
              <div class="object-setting-block" id="object-text-size-setting" hidden>
                <span class="object-setting-label">文字サイズ</span>
                <div class="object-setting-row">
                  <input type="range" id="object-text-size" min="${TEXT_FONT_SIZE_PT_MIN}" max="${TEXT_FONT_SIZE_PT_MAX}" step="1" />
                  <div class="setting-number-wrap">
                    <input type="number" id="object-text-size-num" min="${TEXT_FONT_SIZE_PT_MIN}" max="${TEXT_FONT_SIZE_PT_MAX}" step="1" />
                    <span class="setting-unit">pt</span>
                  </div>
                </div>
              </div>
              <div class="object-setting-block" id="object-transform-setting" hidden>
                <span class="object-setting-label">回転</span>
                <div class="object-setting-row">
                  <input type="range" id="object-rotation" min="0" max="359" step="1" />
                  <div class="setting-number-wrap">
                    <input type="number" id="object-rotation-num" min="0" max="359" step="1" />
                    <span class="setting-unit">°</span>
                  </div>
                </div>
                <button type="button" class="object-setting-btn" id="btn-flip-object">左右反転</button>
              </div>
              <div class="layer-list" id="object-list"></div>
              <div class="layer-actions">
                <button id="btn-clear-object">内容をクリア</button>
              </div>
            </section>
          </aside>
        </div>
      </div>
    `;
  }

  private bindUI(root: HTMLElement): void {
    const drawToolGrid = root.querySelector("#draw-tool-grid")!;
    for (const t of DRAW_TOOLS) {
      const btn = document.createElement("button");
      btn.className = `tool-btn${t.id === this.activeTool ? " active" : ""}`;
      btn.dataset.tool = t.id;
      btn.title = t.label;
      btn.innerHTML = `<span class="tool-icon">${t.icon}</span><span class="tool-label">${t.label}</span>`;
      btn.addEventListener("click", () => this.setTool(t.id));
      drawToolGrid.appendChild(btn);
    }

    const splitTools = root.querySelector("#split-tools")!;
    for (const t of SPLIT_TOOLS) {
      const btn = document.createElement("button");
      btn.className = "split-tool-btn";
      btn.title = t.label;
      btn.innerHTML = `<span class="tool-icon">${t.icon}</span><span class="tool-label">${t.label}</span>`;
      btn.addEventListener("click", () => this.splitSelectedPanel(t.direction));
      splitTools.appendChild(btn);
    }

    root.querySelector("#btn-save-panel-layout")!.addEventListener("click", () => {
      this.saveCurrentPanelLayout();
    });

    root.querySelector("#brush-size")!.addEventListener("input", (e) => {
      this.input.brush.size = Number((e.target as HTMLInputElement).value);
      this.input.refreshBrushPreview();
    });
    root.querySelector("#brush-color")!.addEventListener("input", (e) => {
      this.input.brush.color = (e.target as HTMLInputElement).value;
      this.input.refreshBrushPreview();
    });

    root.querySelectorAll(".orientation-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const orientation = (btn as HTMLElement).dataset.orientation as "portrait" | "landscape";
        if (orientation) this.store.setPageOrientation(orientation);
      });
    });

    root.querySelectorAll("[data-page-size]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pageSize = (btn as HTMLElement).dataset.pageSize as "a4" | "b4";
        if (pageSize) this.store.setPageSize(pageSize);
      });
    });

    root.querySelectorAll("[data-text-writing]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const textWriting = (btn as HTMLElement).dataset.textWriting as "vertical" | "horizontal";
        if (textWriting) this.store.setPageTextWriting(textWriting);
      });
    });

    this.bindTextSizeControl(
      "page-text-size",
      "page-text-size-num",
      (pt) => this.store.setPageDefaultTextFontSizePt(pt),
      () => DEFAULT_TEXT_FONT_SIZE_PT,
    );

    this.bindTextSizeControl(
      "object-text-size",
      "object-text-size-num",
      (pt) => this.updateActiveObjectFontSize(pt),
      () => this.store.getCurrentPage()?.settings.defaultTextFontSizePt ?? DEFAULT_TEXT_FONT_SIZE_PT,
    );

    this.bindRotationControl(
      "object-rotation",
      "object-rotation-num",
      (deg) => this.updateActiveObjectRotation(deg),
      () => 0,
    );

    root.querySelector("#btn-flip-object")!.addEventListener("click", () => {
      const panel = this.store.getSelectedPanel();
      const layer = this.store.getActiveLayer();
      if (!panel || !layer || layer.locked) return;
      this.store.flipObjectHorizontal(panel.id, layer.id);
    });

    const objectTemplates = root.querySelector("#object-templates")!;
    for (const tpl of OBJECT_TEMPLATES) {
      const btn = document.createElement("button");
      btn.className = "object-template-btn";
      btn.dataset.templateId = tpl.id;
      btn.innerHTML = `<span class="tool-icon">${tpl.icon}</span><span class="tool-label">${tpl.label}</span>`;
      btn.addEventListener("click", () => {
        if (!this.store.getSelectedPanel()) return;
        this.store.addObjectLayer(tpl.id);
      });
      objectTemplates.appendChild(btn);
    }

    root.querySelector("#btn-clear-object")!.addEventListener("click", () => {
      const panel = this.store.getSelectedPanel();
      const layer = this.store.getActiveLayer();
      if (panel && layer) {
        this.clearLayer(panel.id, layer.id);
      }
    });

    root.querySelector("#btn-page-add")!.addEventListener("click", () => {
      this.store.addPage();
    });
    root.querySelector("#btn-page-insert")!.addEventListener("click", () => {
      this.store.insertPageAfter();
    });
    root.querySelector("#btn-page-delete")!.addEventListener("click", () => {
      this.store.removePage(this.store.selectedPageId);
    });
    root.querySelector("#btn-page-up")!.addEventListener("click", () => {
      this.store.movePage(this.store.selectedPageId, "up");
    });
    root.querySelector("#btn-page-down")!.addEventListener("click", () => {
      this.store.movePage(this.store.selectedPageId, "down");
    });

    root.querySelector("#btn-save")!.addEventListener("click", () => {
      this.saveDocument();
    });

    root.querySelector("#btn-pdf")!.addEventListener("click", () => {
      void this.exportPdf();
    });

    root.querySelector("#btn-copy-page")!.addEventListener("click", () => {
      void this.copyCurrentPageImage();
    });

    const fileInput = root.querySelector("#file-input") as HTMLInputElement;
    this.fileInput = fileInput;
    root.querySelector("#btn-load")!.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          this.store.loadJSON(reader.result as string);
        } catch {
          alert("ファイルの読み込みに失敗しました");
        }
      };
      reader.readAsText(file);
      fileInput.value = "";
    });
  }

  private bindContextMenu(): void {
    this.canvasEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.contextMenu.hide();
      this.objectContextMenu.hide();

      const page = this.input.pagePointFromClient(e.clientX, e.clientY);
      const panel = this.input.hitTestPanelAt(page);

      if (panel) {
        this.store.selectPanel(panel.id);
        const hitObject = this.input.hitTestObjectAtClient(e.clientX, e.clientY);
        const showPanelMenu =
          !hitObject ||
          hitObject.panel.id !== panel.id ||
          this.isPanelBackgroundLayer(hitObject.layer);

        if (showPanelMenu) {
          this.contextMenu.show(e.clientX, e.clientY, this.panelCanvasMenuItems(panel));
          return;
        }

        this.store.setActiveLayer(hitObject.layer.id);
        this.objectContextMenu.show(
          e.clientX,
          e.clientY,
          this.objectMenuItems(hitObject.panel.id, hitObject.layer),
        );
        return;
      }

      const hitObject = this.input.hitTestObjectAtClient(e.clientX, e.clientY);
      if (hitObject) {
        this.store.selectPanel(hitObject.panel.id);
        this.store.setActiveLayer(hitObject.layer.id);
        this.objectContextMenu.show(
          e.clientX,
          e.clientY,
          this.objectMenuItems(hitObject.panel.id, hitObject.layer),
        );
        return;
      }

      this.contextMenu.show(e.clientX, e.clientY, this.canvasMenuItems());
    });

    const objectList = document.querySelector("#object-list")!;
    objectList.addEventListener("contextmenu", (e: Event) => {
      const ev = e as MouseEvent;
      const item = (ev.target as HTMLElement).closest(".layer-item");
      if (!item) return;
      ev.preventDefault();
      this.contextMenu.hide();
      this.objectContextMenu.hide();
      const panel = this.store.getSelectedPanel();
      if (!panel) return;
      const layerId = (item as HTMLElement).dataset.layerId;
      if (!layerId) return;
      const layer = panel.layers.find((l) => l.id === layerId);
      if (!layer) return;
      this.store.setActiveLayer(layerId);
      this.contextMenu.show(
        ev.clientX,
        ev.clientY,
        this.objectListMenuItems(panel.id, layer.id, layer.name, layer.visible, layer.locked),
      );
    });
  }

  private objectMenuItems(panelId: string, layer: Layer): ObjectContextMenuItem[] {
    const found = this.store.findPanel(panelId);
    const panel = found?.panel;
    const canRemove = (panel?.layers.length ?? 0) > 0;
    return [
      { label: layer.name, disabled: true },
      { separator: true, label: "" },
      {
        label: "移動",
        disabled: layer.locked,
        action: () => this.beginObjectMove(panelId, layer.id),
      },
      {
        label: "90°右回転",
        disabled: layer.locked,
        action: () => this.store.rotateObject(panelId, layer.id, 90),
      },
      {
        label: "90°左回転",
        disabled: layer.locked,
        action: () => this.store.rotateObject(panelId, layer.id, -90),
      },
      {
        label: layer.object.transform.flipX ? "左右反転を解除" : "左右反転",
        disabled: layer.locked,
        action: () => this.store.flipObjectHorizontal(panelId, layer.id),
      },
      ...(isTextEditable(layer)
        ? [{ label: "テキスト編集", action: () => this.editLayerText(panelId, layer.id) }]
        : []),
      { label: UI_OBJECT.objectClear, action: () => this.clearLayer(panelId, layer.id) },
      { label: layer.visible ? "非表示にする" : "表示する", action: () => this.store.updateLayer(layer.id, { visible: !layer.visible }) },
      { label: layer.locked ? "ロック解除" : "ロック", action: () => this.store.updateLayer(layer.id, { locked: !layer.locked }) },
      { separator: true, label: "" },
      { label: UI_OBJECT.objectDelete, danger: true, disabled: !canRemove, action: () => this.store.removeLayerFromPanel(panelId, layer.id) },
    ];
  }

  private beginObjectMove(panelId: string, layerId: string): void {
    this.store.selectPanel(panelId);
    this.store.setActiveLayer(layerId);
    this.setTool("object-move");
  }

  private panelSplitMenuItems(panel: Panel): ContextMenuItem {
    return {
      label: "コマ割り",
      children: [
        {
          label: "横分割",
          action: () => this.store.splitPanel(panel.id, "horizontal", 0.5),
        },
        {
          label: "縦分割",
          action: () => this.store.splitPanel(panel.id, "vertical", 0.5),
        },
      ],
    };
  }

  private panelMergeMenuItems(panel: Panel): ContextMenuItem | null {
    const current = this.store.getCurrentPage();
    if (!current) return null;
    const refs = current.panels.map((p) => ({ id: p.id, rect: p.rect }));
    const partners = findMergeablePanelPartners(refs, panel.id);
    if (partners.length === 0) return null;

    const sideLabel: Record<string, string> = {
      left: "左",
      right: "右",
      top: "上",
      bottom: "下",
    };

    return {
      label: "コマ結合",
      children: partners.map((partner) => {
        const target = current.panels.find((p) => p.id === partner.id)!;
        return {
          label: `コマ ${target.order + 1}（${sideLabel[partner.side]}）と結合`,
          action: () => this.store.mergePanels(panel.id, partner.id),
        };
      }),
    };
  }

  private panelSwapMenuItems(panel: Panel): ContextMenuItem | null {
    const current = this.store.getCurrentPage();
    if (!current) return null;
    const others = current.panels
      .filter((p) => p.id !== panel.id)
      .sort((a, b) => a.order - b.order);
    if (others.length === 0) return null;

    return {
      label: "コマ入れ替え",
      children: others.map((target) => ({
        label: `コマ ${target.order + 1} と入れ替え`,
        action: () => this.store.swapPanelContent(panel.id, target.id),
      })),
    };
  }

  private objectAddMenuItems(panel: Panel): ContextMenuItem {
    return {
      label: "オブジェクト追加",
      children: OBJECT_TEMPLATES.map((tpl) => ({
        label: `${tpl.icon} ${tpl.label}`,
        action: () => this.store.addObjectLayer(tpl.id, panel.id),
      })),
    };
  }

  /** キャンバス上のコマを右クリックしたとき */
  private panelCanvasMenuItems(panel: Panel): ContextMenuItem[] {
    const current = this.store.getCurrentPage();
    const canDelete = (current?.panels.length ?? 0) > 1;
    const swapMenu = this.panelSwapMenuItems(panel);
    const mergeMenu = this.panelMergeMenuItems(panel);
    return [
      { label: `コマ ${panel.order + 1}`, disabled: true },
      { separator: true, label: "" },
      { label: "ペン", action: () => this.setTool("pen") },
      { label: "選択", action: () => this.setTool("select") },
      { separator: true, label: "" },
      this.panelSplitMenuItems(panel),
      ...(mergeMenu ? [mergeMenu] : []),
      ...(swapMenu ? [swapMenu] : []),
      this.objectAddMenuItems(panel),
      { separator: true, label: "" },
      { label: UI_OBJECT.objectClearActive, action: () => this.clearActiveLayer(panel.id) },
      { separator: true, label: "" },
      { label: "コマを削除", danger: true, disabled: !canDelete, action: () => this.store.removePanel(panel.id) },
    ];
  }

  private canvasMenuItems(): ContextMenuItem[] {
    return [
      { label: "ペン", action: () => this.setTool("pen") },
      { label: "消しゴム", action: () => this.setTool("eraser") },
      { label: "選択", action: () => this.setTool("select") },
      { separator: true, label: "" },
      { label: "保存", action: () => this.saveDocument() },
      { label: "読込", action: () => this.fileInput.click() },
    ];
  }

  /** コマ全面の下書き手書きレイヤー（右クリックはコマ操作優先） */
  private isPanelBackgroundLayer(layer: Layer): boolean {
    if (layer.object.templateId !== "hand-draw") return false;
    const t = layer.object.transform;
    return t.x === 0 && t.y === 0 && t.w === 1 && t.h === 1;
  }

  private objectListMenuItems(
    panelId: string,
    layerId: string,
    name: string,
    visible: boolean,
    locked: boolean,
  ): ContextMenuItem[] {
    const found = this.store.findPanel(panelId);
    const panel = found?.panel;
    const canRemove = (panel?.layers.length ?? 0) > 0;
    const layer = panel?.layers.find((l) => l.id === layerId);
    return [
      { label: name, disabled: true },
      { separator: true, label: "" },
      { label: visible ? "非表示にする" : "表示する", action: () => this.store.updateLayer(layerId, { visible: !visible }) },
      { label: locked ? "ロック解除" : "ロック", action: () => this.store.updateLayer(layerId, { locked: !locked }) },
      {
        label: "90°右回転",
        disabled: locked,
        action: () => this.store.rotateObject(panelId, layerId, 90),
      },
      {
        label: "90°左回転",
        disabled: locked,
        action: () => this.store.rotateObject(panelId, layerId, -90),
      },
      {
        label: layer?.object.transform.flipX ? "左右反転を解除" : "左右反転",
        disabled: locked,
        action: () => this.store.flipObjectHorizontal(panelId, layerId),
      },
      ...(layer && isTextEditable(layer)
        ? [{ label: "テキスト編集", action: () => this.editLayerText(panelId, layerId) }]
        : []),
      { label: UI_OBJECT.objectClear, action: () => this.clearLayer(panelId, layerId) },
      { separator: true, label: "" },
      { label: UI_OBJECT.objectDelete, danger: true, disabled: !canRemove, action: () => this.store.removeLayerFromPanel(panelId, layerId) },
    ];
  }

  private clearActiveLayer(panelId: string): void {
    const found = this.store.findPanel(panelId);
    const panel = found?.panel;
    if (!panel) return;
    const layer = panel.layers.find((l) => l.id === panel.activeLayerId);
    if (!layer) return;
    this.clearLayer(panelId, layer.id);
  }

  private clearLayer(panelId: string, layerId: string): void {
    const found = this.store.findPanel(panelId);
    const panel = found?.panel;
    if (!panel) return;
    const layer = panel.layers.find((l) => l.id === layerId);
    if (!layer) return;

    if (isDrawableLayer(layer)) {
      this.store.clearLayerObject(panelId, layerId);
      const page = found!.page;
      this.layerManager.clearHandDraw(panelId, layerId, panel, page);
    } else if (isTextEditable(layer)) {
      const defaultText =
        layer.object.templateId === "text"
          ? "テキスト"
          : layer.object.templateId === "figure"
            ? ""
            : "……";
      this.store.updateObjectText(panelId, layerId, defaultText);
    }
  }

  private editLayerText(panelId: string, layerId: string, currentText?: string): void {
    const found = this.store.findPanel(panelId);
    const panel = found?.panel;
    const layer = panel?.layers.find((l) => l.id === layerId);
    if (!layer || !isTextEditable(layer)) return;
    const current = currentText ?? (layer.object.data as { text: string }).text;
    this.textEditModal.show({
      text: current,
      fontSize: textFontSizePxToPt(
        getLayerFontSize(layer, found!.page.settings.defaultTextFontSizePt),
      ),
      vertical: found!.page.settings.textWriting === "vertical",
      onConfirm: ({ text, fontSize }) =>
        this.store.updateObjectText(panelId, layerId, text, textFontSizePtToPx(fontSize)),
    });
  }

  private bindTextSizeControl(
    rangeId: string,
    numId: string,
    onChange: (pt: number) => void,
    onReset: () => number,
  ): void {
    const range = document.querySelector(`#${rangeId}`) as HTMLInputElement;
    const num = document.querySelector(`#${numId}`) as HTMLInputElement;

    const apply = (pt: number, notify: boolean) => {
      const v = clampTextFontSizePt(pt);
      range.value = String(v);
      num.value = String(v);
      if (notify) onChange(v);
    };

    range.addEventListener("input", () => apply(Number(range.value), true));
    range.addEventListener("dblclick", () => apply(onReset(), true));
    num.addEventListener("change", () =>
      apply(Number(num.value) || TEXT_FONT_SIZE_PT_MIN, true),
    );
  }

  private updateActiveObjectFontSize(pt: number): void {
    const panel = this.store.getSelectedPanel();
    const layer = this.store.getActiveLayer();
    if (!panel || !layer || !isTextEditable(layer)) return;
    const text = (layer.object.data as { text: string }).text;
    this.store.updateObjectText(panel.id, layer.id, text, textFontSizePtToPx(pt));
  }

  private syncTextSizeInputs(
    rangeId: string,
    numId: string,
    pt: number,
  ): void {
    if (
      document.activeElement?.id === rangeId ||
      document.activeElement?.id === numId
    ) {
      return;
    }
    const v = String(clampTextFontSizePt(pt));
    (document.querySelector(`#${rangeId}`) as HTMLInputElement).value = v;
    (document.querySelector(`#${numId}`) as HTMLInputElement).value = v;
  }

  private saveDocument(): void {
    const blob = new Blob([this.store.toJSON()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${this.store.doc.name}.nameman.json`;
    a.click();
  }

  private async exportPdf(): Promise<void> {
    const btn = document.querySelector("#btn-pdf") as HTMLButtonElement;
    btn.disabled = true;
    this.pdfExportOverlay.show(1, this.store.doc.pages.length);
    try {
      await exportDocumentToPdf(this.store.doc, (current, total) => {
        this.pdfExportOverlay.setProgress(current, total);
      });
    } finally {
      this.pdfExportOverlay.hide();
      btn.disabled = false;
    }
  }

  private async copyCurrentPageImage(): Promise<void> {
    const page = this.store.getCurrentPage();
    if (!page) return;

    const btn = document.querySelector("#btn-copy-page") as HTMLButtonElement;
    btn.disabled = true;
    try {
      await copyPageImageToClipboard(page, this.layerManager.getMap());
    } catch {
      alert("クリップボードへのコピーに失敗しました");
    } finally {
      btn.disabled = false;
    }
  }

  private splitSelectedPanel(direction: "horizontal" | "vertical"): void {
    const panel = this.store.getSelectedPanel();
    if (!panel) return;
    this.store.splitPanel(panel.id, direction, 0.5);
  }

  private applyPanelLayoutTemplate(template: PanelLayoutTemplate): void {
    const page = this.store.getCurrentPage();
    if (!page) return;
    const hasContent = page.panels.some((p) => p.layers.length > 0);
    if (
      hasContent &&
      !confirm(`「${template.name}」を適用します。コマ内のオブジェクトは消えます。`)
    ) {
      return;
    }
    this.store.applyPanelLayoutTemplate(template.panels);
  }

  private saveCurrentPanelLayout(): void {
    const panels = this.store.capturePanelLayout();
    if (panels.length === 0) return;
    const name = prompt("テンプレート名");
    if (!name) return;
    try {
      savePanelLayoutTemplate(name, panels);
      this.renderPanelLayoutGrid();
    } catch (err) {
      alert(err instanceof Error ? err.message : "保存に失敗しました");
    }
  }

  private renderPanelLayoutGrid(): void {
    const grid = document.querySelector("#panel-layout-grid")!;
    grid.innerHTML = "";
    for (const tpl of listPanelLayoutTemplates()) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "panel-layout-btn";
      btn.title = `${tpl.name}（右クリックで削除）`;
      btn.innerHTML = `<span class="panel-layout-preview">${panelLayoutPreviewSvg(tpl.panels)}</span><span class="panel-layout-label">${tpl.name}</span>`;
      btn.addEventListener("click", () => this.applyPanelLayoutTemplate(tpl));
      btn.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        if (confirm(`「${tpl.name}」を削除しますか？`)) {
          deletePanelLayoutTemplate(tpl.id);
          this.renderPanelLayoutGrid();
        }
      });
      grid.appendChild(btn);
    }
  }

  private setTool(tool: Tool): void {
    this.activeTool = tool;
    this.input.tool = tool;
    document.querySelectorAll(".tool-btn").forEach((btn) => {
      btn.classList.toggle("active", (btn as HTMLElement).dataset.tool === tool);
    });
    const brushSettings = document.querySelector("#brush-settings") as HTMLElement;
    brushSettings.style.display = tool === "pen" || tool === "eraser" ? "flex" : "none";
    if (tool !== "pen" && tool !== "eraser") {
      this.brushCursor.update(null);
    } else {
      this.input.refreshBrushPreview();
    }
    this.updateCanvasCursor();
  }

  private updateBrushCursor(): void {
    this.brushCursor.update(this.input.getBrushPreview());
  }

  private updateCanvasCursor(): void {
    this.canvasEl.style.cursor =
      this.input.getInteractionCursor() ?? this.cursorForTool(this.activeTool);
  }

  private cursorForTool(tool: Tool): string {
    switch (tool) {
      case "pen": return "crosshair";
      case "eraser": return "cell";
      case "object-move": return "move";
      default: return "default";
    }
  }

  private renderObjectList(): void {
    const list = document.querySelector("#object-list")!;
    const badge = document.querySelector("#object-panel-badge")!;
    const panel = this.store.getSelectedPanel();

    if (!panel) {
      badge.textContent = "";
      list.innerHTML = "";
      return;
    }

    badge.textContent = `${UI_PANEL.panel} ${panel.order + 1}`;
    list.innerHTML = "";
    const layers = [...panel.layers].reverse();

    const canRemove = panel.layers.length > 0;

    if (layers.length === 0) {
      return;
    }

    for (const layer of layers) {
      const tplIcon = OBJECT_TEMPLATES.find((t) => t.id === layer.object.templateId)?.icon ?? "?";
      const item = document.createElement("div");
      item.className = `layer-item${layer.id === panel.activeLayerId ? " active" : ""}`;
      item.dataset.layerId = layer.id;
      item.innerHTML = `
        <button class="layer-vis">${layer.visible ? "👁" : "—"}</button>
        <span class="layer-icon">${tplIcon}</span>
        <span class="layer-name">${layer.name}</span>
        <button class="layer-lock">${layer.locked ? "🔒" : "🔓"}</button>
        <button class="layer-del" ${canRemove ? "" : "disabled"}>×</button>
      `;

      item.addEventListener("click", (e) => {
        if ((e.target as HTMLElement).closest("button, input")) return;
        this.store.setActiveLayer(layer.id);
      });

      item.querySelector(".layer-vis")!.addEventListener("click", (e) => {
        e.stopPropagation();
        this.store.updateLayer(layer.id, { visible: !layer.visible });
      });
      item.querySelector(".layer-lock")!.addEventListener("click", (e) => {
        e.stopPropagation();
        this.store.updateLayer(layer.id, { locked: !layer.locked });
      });
      item.querySelector(".layer-del")!.addEventListener("click", (e) => {
        e.stopPropagation();
        this.store.removeLayerFromPanel(panel.id, layer.id);
      });

      const upBtn = document.createElement("button");
      upBtn.textContent = "▲";
      upBtn.className = "layer-order";
      upBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.store.moveLayer(layer.id, "up");
      });
      item.appendChild(upBtn);

      list.appendChild(item);
    }
  }

  private handleResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.renderer.resize(w, h);
    const page = this.store.getCurrentPage();
    if (page) {
      this.viewport = this.renderer.computeViewport(page, w, h);
    }
    this.render();
    this.input.refreshBrushPreview();
  }

  private refresh(): void {
    const panel = this.store.getSelectedPanel();
    const page = this.store.getCurrentPage();
    if (!page) {
      this.renderPageList();
      this.renderPageInfo();
      return;
    }
    document.querySelectorAll(".object-template-btn").forEach((btn) => {
      (btn as HTMLButtonElement).disabled = !panel;
    });
    document.querySelectorAll(".split-tool-btn").forEach((btn) => {
      (btn as HTMLButtonElement).disabled = !panel;
    });
    const splitBadge = document.querySelector("#split-panel-badge")!;
    splitBadge.textContent = panel ? `${UI_PANEL.panel} ${panel.order + 1}` : "";
    document.querySelector("#btn-clear-object")!.toggleAttribute("disabled", !panel || !panel.activeLayerId);
    this.layerManager.sync(
      page!,
      this.store.selectedPanelId,
      panel?.activeLayerId ?? null,
    );
    this.renderPageList();
    this.renderObjectList();
    this.renderPanelLayoutGrid();
    this.renderPageInfo();
    this.renderObjectTextSize();
    this.renderObjectTransform();
    if (page) {
      this.viewport = this.renderer.computeViewport(
        page,
        this.container.clientWidth,
        this.container.clientHeight,
      );
    }
    this.render();
  }

  private renderPageList(): void {
    const list = document.querySelector("#page-list")!;
    const pages = this.store.doc.pages;
    const selectedId = this.store.selectedPageId;
    const canDelete = pages.length > 1;
    const idx = pages.findIndex((p) => p.id === selectedId);

    list.innerHTML = "";
    pages.forEach((page, i) => {
      const item = document.createElement("li");
      item.className = `page-list-item${page.id === selectedId ? " active" : ""}`;
      item.dataset.pageId = page.id;

      const thumb = document.createElement("img");
      thumb.className = "page-list-thumb";
      thumb.alt = "";
      const cached = this.pageThumbnails.getCached(page.id);
      if (cached) thumb.src = cached;

      const num = document.createElement("span");
      num.className = "page-list-num";
      num.textContent = String(i + 1);

      item.append(thumb, num);
      item.addEventListener("click", () => this.store.selectPage(page.id));
      list.appendChild(item);
    });

    (document.querySelector("#btn-page-delete") as HTMLButtonElement).disabled = !canDelete;
    (document.querySelector("#btn-page-up") as HTMLButtonElement).disabled = idx <= 0;
    (document.querySelector("#btn-page-down") as HTMLButtonElement).disabled =
      idx < 0 || idx >= pages.length - 1;

    this.pageThumbnails.scheduleUpdate(
      pages,
      this.store.selectedPageId,
      this.layerManager.getMap(),
      (pageId, dataUrl) => {
        const img = list.querySelector(
          `[data-page-id="${pageId}"] .page-list-thumb`,
        ) as HTMLImageElement | null;
        if (img) img.src = dataUrl;
      },
    );
  }

  private renderPageInfo(): void {
    const page = this.store.getCurrentPage();
    if (!page) return;
    const { pageSize, orientation, textWriting, width, height } = page.settings;
    const info = document.querySelector("#page-size-info")!;
    const preset = PAGE_PRESETS[pageSize];
    const label =
      orientation === "landscape"
        ? `見開き ${preset.label}×2 (${width}×${height}px)`
        : `${preset.label} (${width}×${height}px)`;
    info.textContent = label;

    document.querySelectorAll("[data-page-size]").forEach((btn) => {
      btn.classList.toggle(
        "active",
        (btn as HTMLElement).dataset.pageSize === pageSize,
      );
    });

    document.querySelectorAll(".orientation-btn[data-orientation]").forEach((btn) => {
      btn.classList.toggle(
        "active",
        (btn as HTMLElement).dataset.orientation === orientation,
      );
    });

    document.querySelectorAll("[data-text-writing]").forEach((btn) => {
      btn.classList.toggle(
        "active",
        (btn as HTMLElement).dataset.textWriting === textWriting,
      );
    });

    this.syncTextSizeInputs("page-text-size", "page-text-size-num", page.settings.defaultTextFontSizePt);
  }

  private bindRotationControl(
    rangeId: string,
    numId: string,
    onChange: (deg: number) => void,
    onReset: () => number,
  ): void {
    const range = document.querySelector(`#${rangeId}`) as HTMLInputElement;
    const num = document.querySelector(`#${numId}`) as HTMLInputElement;

    const apply = (deg: number, notify: boolean) => {
      const v = ((Math.round(deg) % 360) + 360) % 360;
      range.value = String(v);
      num.value = String(v);
      if (notify) onChange(v);
    };

    range.addEventListener("input", () => apply(Number(range.value), true));
    range.addEventListener("dblclick", () => apply(onReset(), true));
    num.addEventListener("change", () => apply(Number(num.value) || 0, true));
  }

  private updateActiveObjectRotation(deg: number): void {
    const panel = this.store.getSelectedPanel();
    const layer = this.store.getActiveLayer();
    if (!panel || !layer || layer.locked) return;
    this.store.setObjectRotation(panel.id, layer.id, deg);
  }

  private syncRotationInputs(rangeId: string, numId: string, deg: number): void {
    if (
      document.activeElement?.id === rangeId ||
      document.activeElement?.id === numId
    ) {
      return;
    }
    const v = String(((Math.round(deg) % 360) + 360) % 360);
    (document.querySelector(`#${rangeId}`) as HTMLInputElement).value = v;
    (document.querySelector(`#${numId}`) as HTMLInputElement).value = v;
  }

  private renderObjectTransform(): void {
    const setting = document.querySelector("#object-transform-setting") as HTMLElement;
    const flipBtn = document.querySelector("#btn-flip-object") as HTMLButtonElement;
    const panel = this.store.getSelectedPanel();
    const layer = this.store.getActiveLayer();

    if (!panel || !layer) {
      setting.hidden = true;
      return;
    }

    setting.hidden = false;
    flipBtn.disabled = layer.locked;
    flipBtn.textContent = layer.object.transform.flipX ? "左右反転を解除" : "左右反転";
    this.syncRotationInputs("object-rotation", "object-rotation-num", layer.object.transform.rotation);
  }

  private renderObjectTextSize(): void {
    const setting = document.querySelector("#object-text-size-setting") as HTMLElement;
    const panel = this.store.getSelectedPanel();
    const layer = this.store.getActiveLayer();
    const page = this.store.getCurrentPage();

    if (!panel || !layer || !page || !isTextEditable(layer)) {
      setting.hidden = true;
      return;
    }

    setting.hidden = false;
    const pt = textFontSizePxToPt(
      getLayerFontSize(layer, page.settings.defaultTextFontSizePt),
    );
    this.syncTextSizeInputs("object-text-size", "object-text-size-num", pt);
  }

  private render(): void {
    const page = this.store.getCurrentPage();
    if (!page) return;
    this.renderer.render(page, this.viewport, {
      showPanels: true,
      selectedPanelId: this.store.selectedPanelId,
      activeLayerId: this.store.getSelectedPanel()?.activeLayerId ?? null,
      layerCanvases: this.layerManager.getMap(),
    });
    this.textOverlay.sync(page, this.viewport, this.renderer);
  }
}
