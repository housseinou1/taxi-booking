import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import { letterStats, sanitizeLetterHtml } from "./letterHtml";

const FONT_FAMILIES = [
  { value: "", label: "correspondence.editor.fontDefault" },
  { value: "Georgia, serif", label: "Georgia" },
  { value: "'Times New Roman', serif", label: "Times New Roman" },
  { value: "Arial, Helvetica, sans-serif", label: "Arial" },
  { value: "Tahoma, sans-serif", label: "Tahoma" },
  { value: "'Courier New', monospace", label: "Courier New" },
  { value: "'Noto Naskh Arabic', 'Traditional Arabic', serif", label: "Noto Naskh Arabic" },
];

const FONT_SIZES = [9, 10, 11, 12, 14, 16, 18, 22, 26];

const LINE_SPACINGS = [1, 1.15, 1.35, 1.5, 1.75, 2];

function findBlockAncestor(node, root) {
  let current = node && node.nodeType === 3 ? node.parentElement : node;
  const blocks = "P,DIV,LI,BLOCKQUOTE,H1,H2,H3,H4,H5,H6";
  while (current && current !== root) {
    if (blocks.includes(current.tagName)) return current;
    current = current.parentElement;
  }
  return null;
}

const RichBodyEditor = forwardRef(function RichBodyEditor(
  { value, onChange, disabled, language, layout = {}, onLayout, fitMode, onFitMode },
  ref
) {
  const { t } = useTranslation();
  const areaRef = useRef(null);
  const historyRef = useRef({ stack: [], index: -1, timer: null });
  const [, forceTick] = useState(0);

  const rtl = language === "ar";
  const stats = useMemo(() => letterStats(value), [value]);

  // Load initial / externally replaced content.
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const clean = sanitizeLetterHtml(value);
    if (area.innerHTML !== clean && document.activeElement !== area) {
      area.innerHTML = clean;
    }
  }, [value]);

  const snapshot = useCallback(() => {
    const h = historyRef.current;
    clearTimeout(h.timer);
    h.timer = setTimeout(() => {
      const html = areaRef.current ? areaRef.current.innerHTML : "";
      if (h.stack[h.index] === html) return;
      h.stack = h.stack.slice(0, h.index + 1);
      h.stack.push(html);
      if (h.stack.length > 60) h.stack.shift();
      h.index = h.stack.length - 1;
      forceTick((n) => n + 1);
    }, 350);
  }, []);

  const commit = useCallback(() => {
    const area = areaRef.current;
    if (!area) return;
    onChange(area.innerHTML);
    snapshot();
  }, [onChange, snapshot]);

  const apply = useCallback(
    (command, arg = null) => {
      if (disabled) return;
      areaRef.current?.focus();
      document.execCommand(command, false, arg);
      commit();
    },
    [disabled, commit]
  );

  const applyBlockStyle = useCallback(
    (prop, val) => {
      if (disabled) return;
      const sel = window.getSelection();
      const anchor = sel && sel.anchorNode ? findBlockAncestor(sel.anchorNode, areaRef.current) : null;
      const block = anchor || areaRef.current;
      if (block && block.style) {
        block.style[prop] = val;
        commit();
      }
    },
    [disabled, commit]
  );

  const applyFontSize = useCallback(
    (pt) => {
      if (disabled || !pt) return;
      areaRef.current?.focus();
      // Standard trick: execCommand fontSize produces <font size="7">, which we
      // then translate to a real pt size on the produced nodes.
      document.execCommand("fontSize", false, "7");
      areaRef.current.querySelectorAll('font[size="7"]').forEach((node) => {
        const span = document.createElement("span");
        span.style.fontSize = `${pt}pt`;
        span.innerHTML = node.innerHTML;
        node.replaceWith(span);
      });
      commit();
    },
    [disabled, commit]
  );

  const insertPageBreak = useCallback(() => {
    if (disabled) return;
    areaRef.current?.focus();
    document.execCommand("insertHTML", false, '<hr class="page-break"><p><br></p>');
    commit();
  }, [disabled, commit]);

  const restore = useCallback(
    (direction) => {
      const h = historyRef.current;
      const next = h.index + direction;
      if (next < 0 || next >= h.stack.length) return;
      h.index = next;
      const html = h.stack[h.index] ?? "";
      if (areaRef.current) areaRef.current.innerHTML = html;
      onChange(html);
      forceTick((n) => n + 1);
    },
    [onChange]
  );

  useImperativeHandle(ref, () => ({
    undo: () => restore(-1),
    redo: () => restore(1),
    canUndo: () => historyRef.current.index > 0,
    canRedo: () => historyRef.current.index < historyRef.current.stack.length - 1,
    insertPageBreak,
  }));

  const Btn = ({ title, label, onClick, active }) => (
    <button
      type="button"
      className={`corr-toolbtn${active ? " corr-toolbtn--active" : ""}`}
      title={title}
      aria-label={title}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {label}
    </button>
  );

  const setLayout = (patch) => onLayout && onLayout(patch);

  return (
    <div className={`corr-rich ${disabled ? "corr-rich--disabled" : ""}`}>
      <div className="corr-rich__toolbar" role="toolbar" aria-label="Text formatting">
        <span className="corr-rich__grouplabel">{t("correspondence.editor.characters", { defaultValue: "Characters" })}</span>
        <select
          className="corr-toolsel"
          title={t("correspondence.editor.fontFamily", { defaultValue: "Font family" })}
          aria-label={t("correspondence.editor.fontFamily", { defaultValue: "Font family" })}
          disabled={disabled}
          onMouseDown={(e) => e.stopPropagation()}
          onChange={(e) => e.target.value && apply("fontName", e.target.value)}
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f.value || "default"} value={f.value} style={{ fontFamily: f.value || undefined }}>
              {t(f.label, { defaultValue: f.label.includes("correspondence") ? "Default font" : f.label })}
            </option>
          ))}
        </select>
        <select
          className="corr-toolsel corr-toolsel--narrow"
          title={t("correspondence.editor.fontSize", { defaultValue: "Font size" })}
          aria-label={t("correspondence.editor.fontSize", { defaultValue: "Font size" })}
          disabled={disabled}
          onChange={(e) => e.target.value && applyFontSize(Number(e.target.value))}
        >
          <option value="">{t("correspondence.editor.size", { defaultValue: "Size" })}</option>
          {FONT_SIZES.map((s) => (
            <option key={s} value={s}>{s}pt</option>
          ))}
        </select>
        <Btn title="Bold" label="B" onClick={() => apply("bold")} />
        <Btn title="Italic" label="I" onClick={() => apply("italic")} />
        <Btn title="Underline" label="U" onClick={() => apply("underline")} />
        <label className="corr-toolbtn corr-toolbtn--color" title={t("correspondence.editor.textColor", { defaultValue: "Text color" })}>
          A
          <input type="color" disabled={disabled} onChange={(e) => apply("foreColor", e.target.value)} />
        </label>
        <label className="corr-toolbtn corr-toolbtn--color" title={t("correspondence.editor.highlight", { defaultValue: "Text highlight" })}>
          <span style={{ background: "#FFC400", padding: "0 3px" }}>A</span>
          <input type="color" disabled={disabled} onChange={(e) => apply("hiliteColor", e.target.value)} />
        </label>
        <Btn title={t("correspondence.editor.clearFormat", { defaultValue: "Clear formatting" })} label="Tx" onClick={() => apply("removeFormat")} />
        <Btn title={t("correspondence.editor.superscript", { defaultValue: "Superscript" })} label="x²" onClick={() => apply("superscript")} />
        <Btn title={t("correspondence.editor.subscript", { defaultValue: "Subscript" })} label="x₂" onClick={() => apply("subscript")} />
      </div>

      <div className="corr-rich__toolbar" role="toolbar" aria-label="Paragraph formatting">
        <span className="corr-rich__grouplabel">{t("correspondence.editor.paragraph", { defaultValue: "Paragraph" })}</span>
        <Btn title={t("correspondence.editor.alignLeft", { defaultValue: "Align left" })} label="◧" onClick={() => apply("justifyLeft")} />
        <Btn title={t("correspondence.editor.alignCenter", { defaultValue: "Align center" })} label="◫" onClick={() => apply("justifyCenter")} />
        <Btn title={t("correspondence.editor.alignRight", { defaultValue: "Align right" })} label="◨" onClick={() => apply("justifyRight")} />
        <Btn title={t("correspondence.editor.justify", { defaultValue: "Justify" })} label="☰" onClick={() => apply("justifyFull")} />
        <select
          className="corr-toolsel corr-toolsel--narrow"
          title={t("correspondence.editor.lineSpacing", { defaultValue: "Line spacing" })}
          aria-label={t("correspondence.editor.lineSpacing", { defaultValue: "Line spacing" })}
          disabled={disabled}
          onChange={(e) => e.target.value && applyBlockStyle("lineHeight", e.target.value)}
        >
          <option value="">{t("correspondence.editor.spacing", { defaultValue: "Spacing" })}</option>
          {LINE_SPACINGS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <Btn title={t("correspondence.editor.spaceBefore", { defaultValue: "Paragraph spacing" })} label="↕¶" onClick={() => applyBlockStyle("marginTop", "8pt")} />
        <Btn title={t("correspondence.editor.indent", { defaultValue: "Increase indent" })} label="⇥" onClick={() => apply("indent")} />
        <Btn title={t("correspondence.editor.outdent", { defaultValue: "Decrease indent" })} label="⇤" onClick={() => apply("outdent")} />
        <Btn title={t("correspondence.editor.bullets", { defaultValue: "Bulleted list" })} label="•≡" onClick={() => apply("insertUnorderedList")} />
        <Btn title={t("correspondence.editor.numbering", { defaultValue: "Numbered list" })} label="1≡" onClick={() => apply("insertOrderedList")} />
        <Btn title={t("correspondence.editor.ltr", { defaultValue: "Left-to-right" })} label="LTR" onClick={() => { applyBlockStyle("direction", "ltr"); applyBlockStyle("textAlign", "left"); }} />
        <Btn title={t("correspondence.editor.rtl", { defaultValue: "Right-to-left" })} label="RTL" onClick={() => { applyBlockStyle("direction", "rtl"); applyBlockStyle("textAlign", "right"); }} />
      </div>

      <div className="corr-rich__toolbar" role="toolbar" aria-label="Page layout">
        <span className="corr-rich__grouplabel">{t("correspondence.editor.pageLayout", { defaultValue: "Page layout" })}</span>
        <span className="corr-toolbtn corr-toolbtn--static" title="A4">A4</span>
        <select
          className="corr-toolsel"
          title={t("correspondence.editor.orientation", { defaultValue: "Orientation" })}
          aria-label={t("correspondence.editor.orientation", { defaultValue: "Orientation" })}
          disabled={disabled}
          value={layout.page_orientation || "portrait"}
          onChange={(e) => setLayout({ page_orientation: e.target.value })}
        >
          <option value="portrait">{t("correspondence.editor.portrait", { defaultValue: "Portrait" })}</option>
          <option value="landscape">{t("correspondence.editor.landscape", { defaultValue: "Landscape" })}</option>
        </select>
        <select
          className="corr-toolsel"
          title={t("correspondence.editor.margins", { defaultValue: "Page margins" })}
          aria-label={t("correspondence.editor.margins", { defaultValue: "Page margins" })}
          disabled={disabled}
          value={layout.page_margins || "normal"}
          onChange={(e) => setLayout({ page_margins: e.target.value })}
        >
          <option value="narrow">{t("correspondence.editor.marginNarrow", { defaultValue: "Narrow margins" })}</option>
          <option value="normal">{t("correspondence.editor.marginNormal", { defaultValue: "Normal margins" })}</option>
          <option value="wide">{t("correspondence.editor.marginWide", { defaultValue: "Wide margins" })}</option>
        </select>
        <label className="corr-toolcheck" title={t("correspondence.editor.pageNumbers", { defaultValue: "Page numbering" })}>
          <input
            type="checkbox"
            disabled={disabled}
            checked={layout.page_numbering !== false}
            onChange={(e) => setLayout({ page_numbering: e.target.checked })}
          />
          {t("correspondence.editor.pageNumbersShort", { defaultValue: "Page №" })}
        </label>
        <Btn title={t("correspondence.editor.pageBreak", { defaultValue: "Insert page break" })} label="⎗" onClick={insertPageBreak} />
        <select
          className="corr-toolsel"
          title={t("correspondence.editor.fit", { defaultValue: "Display fit" })}
          aria-label={t("correspondence.editor.fit", { defaultValue: "Display fit" })}
          value={fitMode || "width"}
          onChange={(e) => onFitMode && onFitMode(e.target.value)}
        >
          <option value="page">{t("correspondence.editor.fitPage", { defaultValue: "Fit to page" })}</option>
          <option value="width">{t("correspondence.editor.fitWidth", { defaultValue: "Fit to width" })}</option>
          <option value="actual">{t("correspondence.editor.fitActual", { defaultValue: "Actual size" })}</option>
        </select>
      </div>

      <div
        ref={areaRef}
        className="corr-rich__area corr-editor"
        contentEditable={!disabled}
        role="textbox"
        aria-multiline="true"
        aria-label={t("correspondence.body", { defaultValue: "Letter content" })}
        dir={rtl ? "rtl" : "ltr"}
        onInput={commit}
        onBlur={commit}
        suppressContentEditableWarning
      />
      <div className="corr-rich__stats" aria-live="off">
        {t("correspondence.editor.stats", {
          defaultValue: "{{chars}} characters · {{charsNoSpace}} without spaces · {{words}} words · ~{{pages}} page(s)",
          chars: stats.chars,
          charsNoSpace: stats.charsNoSpace,
          words: stats.words,
          pages: stats.pages,
        })}
      </div>
    </div>
  );
});

export default RichBodyEditor;
