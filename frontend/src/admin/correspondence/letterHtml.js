// Sanitized rich-text helpers for the correspondence letter body.
// Mirrors backend/taxi/correspondence/services/richtext.py — the same
// whitelist is applied on the client so previews can render editor HTML
// without ever executing pasted markup.

const BLOCK_TAGS = new Set(["P", "DIV", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6"]);
const INLINE_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "S", "STRIKE", "SUB", "SUP", "BR", "SPAN", "FONT"]);
const LIST_TAGS = new Set(["UL", "OL", "LI"]);
const ALLOWED = new Set([...BLOCK_TAGS, ...INLINE_TAGS, ...LIST_TAGS, "HR"]);
const DROP_CONTENT = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "TITLE", "TEXTAREA", "NOSCRIPT", "TEMPLATE"]);

const STYLE_PROPS = new Set([
  "color",
  "background-color",
  "text-align",
  "direction",
  "padding-left",
  "margin",
  "margin-left",
  "margin-top",
  "margin-bottom",
  "line-height",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "text-decoration",
  "text-indent",
]);
const SAFE_VALUE = /^[a-zA-Z0-9\s,.'"#%()\-/;:!&]+$/;
const ALIGNS = new Set(["left", "right", "center", "justify", "start", "end"]);

function cleanStyle(style) {
  const kept = [];
  (style || "").split(";").forEach((decl) => {
    const idx = decl.indexOf(":");
    if (idx < 0) return;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const value = decl.slice(idx + 1).trim();
    if (!STYLE_PROPS.has(prop) || !value) return;
    if (value.length > 120 || !SAFE_VALUE.test(value)) return;
    kept.push(`${prop}: ${value}`);
  });
  return kept.join("; ");
}

function sanitizeNode(node, out) {
  if (node.nodeType === 3 /* text */) {
    out.push(node.textContent);
    return;
  }
  if (node.nodeType !== 1) return;
  const tag = node.tagName;
  if (DROP_CONTENT.has(tag)) return;
  if (!ALLOWED.has(tag)) {
    node.childNodes.forEach((child) => sanitizeNode(child, out));
    return;
  }
  const attrs = [];
  const style = cleanStyle(node.getAttribute("style"));
  if (style) attrs.push(`style="${style.replace(/"/g, "'")}"`);
  const align = (node.getAttribute("align") || "").toLowerCase();
  if (ALIGNS.has(align)) attrs.push(`align="${align}"`);
  const dir = (node.getAttribute("dir") || "").toLowerCase();
  if (dir === "ltr" || dir === "rtl") attrs.push(`dir="${dir}"`);
  if ((node.getAttribute("class") || "").includes("page-break")) attrs.push('class="page-break"');
  const name = tag.toLowerCase();
  const open = attrs.length ? `<${name} ${attrs.join(" ")}>` : `<${name}>`;
  if (tag === "BR" || tag === "HR") {
    out.push(attrs.length ? `<${name} ${attrs.join(" ")}/>` : `<${name}/>`);
    return;
  }
  out.push(open);
  node.childNodes.forEach((child) => sanitizeNode(child, out));
  out.push(`</${name}>`);
}

export function looksLikeHtml(value) {
  return /<[a-zA-Z][^>]*>/.test(value || "");
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function sanitizeLetterHtml(value) {
  const raw = (value || "").replace(/^\n+|\n+$/g, "");
  if (!raw.trim()) return "";
  if (!looksLikeHtml(raw)) {
    return escapeHtml(raw).replace(/\n/g, "<br>");
  }
  const doc = new DOMParser().parseFromString(`<div>${raw}</div>`, "text/html");
  const root = doc.body.firstChild;
  const out = [];
  root.childNodes.forEach((child) => sanitizeNode(child, out));
  return out.join("");
}

export function letterHtmlToText(value) {
  if (!value) return "";
  if (!looksLikeHtml(value)) return value;
  const doc = new DOMParser().parseFromString(`<div>${sanitizeLetterHtml(value)}</div>`, "text/html");
  let text = "";
  // Walk manually so block elements contribute line breaks.
  const walk = (node) => {
    if (node.nodeType === 3) {
      text += node.textContent;
      return;
    }
    if (node.nodeType !== 1) return;
    const isBlock = BLOCK_TAGS.has(node.tagName) || node.tagName === "LI" || node.tagName === "HR";
    if (isBlock && text && !text.endsWith("\n")) text += "\n";
    if (node.tagName === "BR") {
      text += "\n";
      return;
    }
    node.childNodes.forEach(walk);
    if (isBlock && !text.endsWith("\n")) text += "\n";
  };
  doc.body.firstChild.childNodes.forEach(walk);
  return text.replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");
}

export function letterStats(value) {
  const text = letterHtmlToText(value);
  const chars = text.length;
  const charsNoSpace = text.replace(/\s/g, "").length;
  const words = (text.match(/[^\s]+/g) || []).length;
  // Rough A4 estimate: ~55 chars/line × ~40 lines/page of body area.
  const pages = Math.max(1, Math.ceil(chars / 2200));
  return { chars, charsNoSpace, words, pages };
}

const _norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Mirror of workflow.find_duplicate_warnings — warns when structured fields
 * (subject/recipient/greeting/closing/place/date) are re-typed inside the body.
 */
export function findDuplicateWarnings(doc = {}) {
  const text = _norm(letterHtmlToText(doc.body));
  if (text.length < 10) return [];
  const warnings = [];
  const has = (v) => {
    const n = _norm(v);
    return n.length >= 6 && text.includes(n);
  };
  if (has(doc.subject)) warnings.push("subject");
  if (has(doc.greeting)) warnings.push("greeting");
  if (has(doc.closing)) warnings.push("closing");
  if (has(doc.recipient_name)) warnings.push("recipient");
  if (has(doc.city_name) || has(doc.place_of_issuance)) warnings.push("place");
  if (/\b(19|20)\d{2}\b/.test(text) && /(fait a|fait le|nouakchott le|dated|date de)/.test(text)) {
    warnings.push("date");
  }
  return warnings;
}
