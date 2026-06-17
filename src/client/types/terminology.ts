/**
 * ユーザー向け UI ラベル
 *
 * 左サイドバー … ページ管理
 * 右サイドバー … コマ割り・描画・オブジェクト
 *
 * 補助説明文（info-text・hint・alert）は原則置かない。
 */
export const UI_PAGE = {
  page: "ページ",
  save: "保存",
  load: "読込",
  pdf: "PDF",
  copyImage: "ページを画像コピー",
  add: "追加",
  insert: "挿入",
  delete: "削除",
} as const;

export const UI_PANEL = {
  panel: "コマ",
} as const;

/** 右サイドバー — オブジェクト */
export const UI_OBJECT = {
  object: "オブジェクト",
  objectAdd: "オブジェクトを追加",
  objectList: "オブジェクト",
  objectDelete: "オブジェクトを削除",
  objectClear: "オブジェクトをクリア",
  objectClearActive: "選択中オブジェクトをクリア",
} as const;

/** @deprecated UI_PAGE / UI_PANEL / UI_OBJECT を使う */
export const UI = { ...UI_PAGE, ...UI_PANEL, ...UI_OBJECT } as const;
