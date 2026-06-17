const GOOGLE_FONTS_CSS =
  "https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&family=Noto+Serif+JP:wght@400;700&display=swap";

const FONT_URL_RE =
  /url\(\s*(['"]?)(https:\/\/fonts\.gstatic\.com\/[^)'"]+)\1\s*\)/g;

let embeddedFontCssPromise: Promise<string> | null = null;

/** SVG foreignObject 用 — 外部参照なしの @font-face（canvas taint 回避） */
export function getEmbeddedFontCss(): Promise<string> {
  if (!embeddedFontCssPromise) {
    embeddedFontCssPromise = buildEmbeddedFontCss();
  }
  return embeddedFontCssPromise;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function escapeCdata(text: string): string {
  return text.replace(/\]\]>/g, "]]]]><![CDATA[>");
}

async function buildEmbeddedFontCss(): Promise<string> {
  const cssText = await fetch(GOOGLE_FONTS_CSS).then((r) => r.text());
  const urls = [...new Set([...cssText.matchAll(FONT_URL_RE)].map((m) => m[2]!))];

  let result = cssText;
  for (const url of urls) {
    const buffer = await fetch(url).then((r) => r.arrayBuffer());
    const format = url.includes(".woff2") ? "woff2" : "woff";
    const dataUri = `url(data:font/${format};base64,${arrayBufferToBase64(buffer)}) format("${format}")`;
    result = result.replace(
      new RegExp(`url\\(\\s*['"]?${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}['"]?\\s*\\)`, "g"),
      dataUri,
    );
  }

  if (/url\(\s*https?:\/\//.test(result)) {
    console.warn("Font embedding incomplete — falling back to system fonts");
    return "";
  }
  return escapeCdata(result);
}
