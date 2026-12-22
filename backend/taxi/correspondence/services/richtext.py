"""Rich-text body support for official correspondence.

The letter body may contain a small, sanitized HTML subset produced by the
in-app editor (inline emphasis, colors, fonts, alignment, indentation, lists,
direction and explicit page breaks). Everything else is stripped so a body
can never carry scripts, event handlers or unexpected markup into the PDF,
Word export or live preview.
"""

from __future__ import annotations

import re
from html import escape as html_escape
from html.parser import HTMLParser
from xml.sax.saxutils import escape


def _escape_attr(value: str) -> str:
    return html_escape(value, quote=True)

# ---------------------------------------------------------------------------
# Whitelist
# ---------------------------------------------------------------------------

_BLOCK_TAGS = {"p", "div", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6"}
_INLINE_TAGS = {
    "b": "b",
    "strong": "b",
    "i": "i",
    "em": "i",
    "u": "u",
    "s": "s",
    "strike": "s",
    "sub": "sub",
    "sup": "sup",
    "br": "br",
    "font": "font",
    "span": "span",
}
_LIST_TAGS = {"ul", "ol", "li"}
_ALLOWED_TAGS = _BLOCK_TAGS | set(_INLINE_TAGS) | _LIST_TAGS | {"hr"}
_VOID = {"br", "hr"}

_STYLE_PROPS = {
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
}

_SAFE_VALUE = re.compile(r"^[a-zA-Z0-9\s,.'\"#%()\-/;:!؜&]+$")
_ALIGN = {"left", "right", "center", "justify", "start", "end"}


def _clean_style(style: str) -> str:
    """Keep only whitelisted CSS declarations with plain values."""
    kept: list[str] = []
    for decl in (style or "").split(";"):
        if ":" not in decl:
            continue
        prop, _, value = decl.partition(":")
        prop = prop.strip().lower()
        value = value.strip()
        if prop not in _STYLE_PROPS or not value:
            continue
        if len(value) > 120 or not _SAFE_VALUE.match(value):
            continue
        kept.append(f"{prop}: {value}")
    return "; ".join(kept)


# Containers whose entire contents are dropped, not just the tag itself.
_DROP_CONTENT = {"script", "style", "iframe", "object", "embed", "svg", "math",
                 "title", "textarea", "noscript", "template"}


class _Sanitizer(HTMLParser):
    """Rebuild the body keeping only whitelisted tags, styles and classes."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.out: list[str] = []
        self._drop = 0

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag in _DROP_CONTENT:
            self._drop += 1
            return
        if self._drop or tag not in _ALLOWED_TAGS:
            return
        tag = _INLINE_TAGS.get(tag, tag)
        keep_attrs: list[str] = []
        attrs_d = dict(attrs)
        style = _clean_style(attrs_d.get("style", ""))
        if style:
            keep_attrs.append(f'style="{_escape_attr(style)}"')
        align = (attrs_d.get("align") or "").strip().lower()
        if align in _ALIGN:
            keep_attrs.append(f'align="{align}"')
        direction = (attrs_d.get("dir") or "").strip().lower()
        if direction in {"ltr", "rtl"}:
            keep_attrs.append(f'dir="{direction}"')
        klass = (attrs_d.get("class") or "").strip()
        if "page-break" in klass:
            keep_attrs.append('class="page-break"')
        face = (attrs_d.get("face") or "").strip()
        if tag == "font" and face and len(face) < 60:
            keep_attrs.append(f'face="{_escape_attr(face)}"')
        color = (attrs_d.get("color") or "").strip()
        if tag == "font" and color and len(color) < 40 and _SAFE_VALUE.match(color):
            keep_attrs.append(f'color="{_escape_attr(color)}"')
        suffix = (" " + " ".join(keep_attrs)) if keep_attrs else ""
        self.out.append(f"<{tag}{suffix}>" if tag not in _VOID else f"<{tag}{suffix}/>")

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        tag = _INLINE_TAGS.get(tag.lower(), tag.lower())
        if tag.lower() in _DROP_CONTENT:
            if self._drop:
                self._drop -= 1
            return
        if self._drop:
            return
        if tag in _ALLOWED_TAGS and tag not in _VOID:
            self.out.append(f"</{tag}>")

    def handle_data(self, data):
        if not self._drop:
            self.out.append(escape(data))

    def handle_entityref(self, name):  # defensive — convert_charrefs covers it
        self.out.append(f"&{name};")

    def handle_charref(self, name):
        self.out.append(f"&#{name};")


def looks_like_html(value: str) -> bool:
    return bool(value and re.search(r"<[a-zA-Z][^>]*>", value))


def sanitize_body_html(value: str) -> str:
    """Return the body as clean whitelisted HTML.

    Plain-text bodies (all legacy content) pass through escaped with line
    breaks preserved — they remain valid HTML fragments afterwards.
    """
    raw = (value or "").strip("\n")
    if not raw.strip():
        return ""
    if not looks_like_html(raw):
        return escape(raw).replace("\n", "<br>")
    parser = _Sanitizer()
    parser.feed(raw)
    parser.close()
    return "".join(parser.out)


def html_to_text(html: str) -> str:
    """Plain-text rendering of a sanitized body — counters, copy, dedup."""

    class _Text(HTMLParser):
        def __init__(self):
            super().__init__(convert_charrefs=True)
            self.parts: list[str] = []
            self._drop = 0

        def handle_starttag(self, tag, attrs):
            tag = tag.lower()
            if tag in _DROP_CONTENT:
                self._drop += 1
            elif self._drop:
                return
            elif tag in _BLOCK_TAGS | {"hr"}:
                self.parts.append("\n")
            elif tag == "br":
                self.parts.append("\n")

        def handle_endtag(self, tag):
            tag = tag.lower()
            if tag in _DROP_CONTENT:
                if self._drop:
                    self._drop -= 1
            elif not self._drop and tag in _BLOCK_TAGS:
                self.parts.append("\n")

        def handle_data(self, data):
            if not self._drop:
                self.parts.append(data)

    if not looks_like_html(html or ""):
        return html or ""
    parser = _Text()
    parser.feed(html)
    parser.close()
    text = "".join(parser.parts)
    return re.sub(r"\n{3,}", "\n\n", text).strip("\n")


# ---------------------------------------------------------------------------
# Block extraction — shared shape for the PDF renderer
# ---------------------------------------------------------------------------


def body_blocks(html: str) -> list[dict]:
    """Split sanitized HTML into renderable blocks.

    Each block: {"kind": "paragraph"|"bullet"|"number"|"break",
                 "index": int (list position), "text": inline-markup string,
                 "align": str, "dir": str, "indent": float(mm),
                 "space_before": pt, "space_after": pt, "leading": float|None}
    Inline markup is ReportLab-Paragraph compatible (<b><i><u><font><sub><sup><br/>).
    """
    html = sanitize_body_html(html)
    if not html:
        return [{"kind": "paragraph", "index": 0, "text": "", "align": None, "dir": None,
                 "indent": 0.0, "space_before": 0.0, "space_after": 0.0, "leading": None}]

    parser = _BlockParser()
    parser.feed(html)
    parser.close()
    blocks = [b for b in parser.blocks if b["kind"] == "break" or b["text"].strip()]
    if not blocks:
        blocks = [{"kind": "paragraph", "index": 0, "text": "", "align": None, "dir": None,
                   "indent": 0.0, "space_before": 0.0, "space_after": 0.0, "leading": None}]
    return blocks


def _mm(value: str) -> float:
    m = re.match(r"^(-?\d+(?:\.\d+)?)(mm|px|pt|cm|in|em|%)?$", value.strip())
    if not m:
        return 0.0
    amount = float(m.group(1))
    unit = m.group(2) or "px"
    factors = {"mm": 1.0, "cm": 10.0, "in": 25.4, "pt": 25.4 / 72, "px": 25.4 / 96, "em": 4.0, "%": 0.0}
    return amount * factors.get(unit, 0.0)


def _pt(value: str) -> float:
    m = re.match(r"^(\d+(?:\.\d+)?)(pt|px|mm)?$", value.strip())
    if not m:
        return 0.0
    amount = float(m.group(1))
    unit = m.group(2) or "pt"
    factors = {"pt": 1.0, "px": 0.75, "mm": 72 / 25.4}
    return amount * factors.get(unit, 0.0)


def _parse_style(style: str) -> dict:
    out: dict = {}
    for decl in (style or "").split(";"):
        if ":" not in decl:
            continue
        prop, _, value = decl.partition(":")
        out[prop.strip().lower()] = value.strip()
    return out


class _BlockParser(HTMLParser):
    """Walk sanitized HTML and emit block dicts with RL-compatible inline markup."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.blocks: list[dict] = []
        self._cur: dict | None = None
        self._list_stack: list[tuple[str, int]] = []
        self._inline_stack: list[tuple[str, str | None]] = []
        self._skip = 0

    # -- block lifecycle -------------------------------------------------
    def _ensure(self) -> dict:
        if self._cur is None:
            self._cur = {"kind": "paragraph", "index": 0, "text": "", "align": None,
                         "dir": None, "indent": 0.0, "space_before": 0.0,
                         "space_after": 0.0, "leading": None}
        return self._cur

    def _flush(self):
        if self._cur is not None:
            self.blocks.append(self._cur)
            self._cur = None

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if self._skip:
            self._skip += 1
            return
        if tag in _DROP_CONTENT:
            self._skip = 1
            return
        attrs_d = dict(attrs)
        style = _parse_style(attrs_d.get("style", ""))
        if tag in _BLOCK_TAGS or (tag == "hr" and "page-break" not in (attrs_d.get("class") or "")):
            if tag == "hr":
                self._flush()
                self._ensure()
                self._cur["text"] += "<br/>"
                self._flush()
                return
            self._flush()
            block = self._ensure()
            align = (attrs_d.get("align") or style.get("text-align") or "").lower()
            if align in _ALIGN:
                block["align"] = {"start": "left", "end": "right"}.get(align, align)
            if attrs_d.get("dir"):
                block["dir"] = attrs_d["dir"].lower()
            if style.get("direction"):
                block["dir"] = style["direction"].lower()
            indent_src = style.get("padding-left") or style.get("margin-left") or ""
            if indent_src:
                block["indent"] = max(0.0, _mm(indent_src))
            if style.get("margin-top"):
                block["space_before"] = _pt(style["margin-top"])
            if style.get("margin-bottom"):
                block["space_after"] = _pt(style["margin-bottom"])
            if style.get("line-height"):
                lh = style["line-height"].strip()
                m = re.match(r"^(\d+(?:\.\d+)?)$", lh)
                if m:
                    block["leading"] = float(m.group(1))
                else:
                    px = re.match(r"^(\d+(?:\.\d+)?)(pt|px|mm)$", lh)
                    if px:
                        block["leading"] = _pt(lh) / 11.0
            return
        if tag == "hr" or "page-break" in (attrs_d.get("class") or ""):
            self._flush()
            self.blocks.append({"kind": "break", "index": 0, "text": "", "align": None,
                                "dir": None, "indent": 0.0, "space_before": 0.0,
                                "space_after": 0.0, "leading": None})
            return
        if tag in {"ul", "ol"}:
            self._list_stack.append((tag, 0))
            self._flush()
            return
        if tag == "li":
            self._flush()
            kind, num = "bullet", 0
            if self._list_stack:
                list_tag, count = self._list_stack[-1]
                count += 1
                self._list_stack[-1] = (list_tag, count)
                kind, num = ("number", count) if list_tag == "ol" else ("bullet", 0)
            block = self._ensure()
            block["kind"] = kind
            block["index"] = num
            block["indent"] = block["indent"] or 6.0
            if attrs_d.get("dir"):
                block["dir"] = attrs_d["dir"].lower()
            if style.get("text-align") in _ALIGN:
                block["align"] = style["text-align"].lower()
            return
        if tag == "br":
            self._ensure()["text"] += "<br/>"
            return
        # inline formatting
        marker = self._inline_marker(tag, attrs_d, style)
        if marker is not None:
            open_tag, close_tag = marker
            self._inline_stack.append((tag, close_tag))
            self._ensure()["text"] += open_tag
            return
        self._skip += 1

    def handle_startendtag(self, tag, attrs):
        tag = tag.lower()
        if tag == "br":
            self._ensure()["text"] += "<br/>"
        elif tag == "hr":
            self._flush()
            self.blocks.append({"kind": "break", "index": 0, "text": "", "align": None,
                                "dir": None, "indent": 0.0, "space_before": 0.0,
                                "space_after": 0.0, "leading": None})
        elif "page-break" in (dict(attrs).get("class") or ""):
            self.handle_starttag(tag, attrs)
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if self._skip:
            self._skip -= 1
            return
        if tag in _BLOCK_TAGS or tag == "li":
            self._flush()
            return
        if tag in {"ul", "ol"}:
            if self._list_stack:
                self._list_stack.pop()
            self._flush()
            return
        if self._inline_stack and self._inline_stack[-1][0] == tag:
            _, close_tag = self._inline_stack.pop()
            self._ensure()["text"] += close_tag
            return

    def handle_data(self, data):
        if data and not self._skip:
            self._ensure()["text"] += escape(data)

    def close(self):
        super().close()
        self._flush()

    # -- inline mapping --------------------------------------------------
    _SIMPLE = {"b": ("<b>", "</b>"), "strong": ("<b>", "</b>"),
               "i": ("<i>", "</i>"), "em": ("<i>", "</i>"),
               "u": ("<u>", "</u>"), "s": ("<strike>", "</strike>"),
               "strike": ("<strike>", "</strike>"),
               "sub": ("<sub>", "</sub>"), "sup": ("<super>", "</super>")}

    def _inline_marker(self, tag, attrs_d, style) -> tuple[str, str] | None:
        if tag in self._SIMPLE:
            return self._SIMPLE[tag]
        if tag in {"span", "font"}:
            attrs: list[str] = []
            color = style.get("color") or attrs_d.get("color")
            if color:
                attrs.append(f'color="{color}"')
            bg = style.get("background-color")
            if bg:
                attrs.append(f'backColor="{bg}"')
            size = style.get("font-size") or attrs_d.get("size")
            if size:
                m = re.match(r"^(\d+(?:\.\d+)?)(pt|px)?$", size.strip())
                if m:
                    pts = float(m.group(1)) * (0.75 if (m.group(2) or "pt") == "px" else 1.0)
                    attrs.append(f'size="{pts:g}"')
            face = style.get("font-family") or attrs_d.get("face")
            if face:
                attrs.append(f'face="{face.split(",")[0].strip().strip(chr(39) + chr(34))}"')
            if style.get("font-weight") in {"bold", "600", "700", "800", "900"}:
                return "<b>", "</b>"
            if style.get("font-style") == "italic":
                return "<i>", "</i>"
            if "underline" in style.get("text-decoration", ""):
                return "<u>", "</u>"
            if attrs:
                return f'<font {" ".join(attrs)}>', "</font>"
            return "", ""
        return None
