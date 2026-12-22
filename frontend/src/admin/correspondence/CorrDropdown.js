import React, { useCallback, useEffect, useRef, useState } from "react";

import AdminTopNavIcon from "../layouts/AdminTopNavIcons";

/**
 * CorrDropdown — single accessible dropdown used across the correspondence
 * module for section navigation, document actions and preview/export tools.
 *
 * items: [{
 *   key, label, icon,
 *   href?,      — navigates via a real link (keeps middle-click/open-in-tab)
 *   onClick?,   — action handler
 *   active?,    — highlighted as the current page/action context
 *   danger?,    — red styling (rejection, cancellation)
 *   disabled?,  — visible but inert
 * }]
 */
export default function CorrDropdown({ id, label, icon, items, tone = "neutral", ariaLabel }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const btnRef = useRef(null);
  const itemRefs = useRef([]);

  const enabledIndexes = items.map((item, idx) => (item.disabled ? -1 : idx)).filter((idx) => idx >= 0);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (!wrapRef.current?.contains(e.target)) close();
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        close();
        btnRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  const focusItem = useCallback(
    (index) => {
      const el = itemRefs.current[index];
      if (el && typeof el.focus === "function") el.focus();
    },
    []
  );

  const focusFrom = useCallback(
    (current, step) => {
      if (!enabledIndexes.length) return;
      const pos = Math.max(enabledIndexes.indexOf(current), 0);
      const next = enabledIndexes[(pos + step + enabledIndexes.length) % enabledIndexes.length];
      focusItem(next);
    },
    [enabledIndexes, focusItem]
  );

  const onButtonKeyDown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      setTimeout(() => focusItem(e.key === "ArrowUp" ? enabledIndexes[enabledIndexes.length - 1] : enabledIndexes[0]), 0);
    }
  };

  const onItemKeyDown = (e, idx) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusFrom(idx, 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusFrom(idx, -1);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusItem(enabledIndexes[0]);
    } else if (e.key === "End") {
      e.preventDefault();
      focusItem(enabledIndexes[enabledIndexes.length - 1]);
    } else if (e.key === "Tab") {
      close();
    }
  };

  const activate = (item) => {
    if (item.disabled) return;
    close();
    if (item.onClick) item.onClick();
    // href items navigate natively through the anchor element.
  };

  return (
    <div className={`corr-dropdown corr-dropdown--${tone}`} ref={wrapRef}>
      <button
        type="button"
        ref={btnRef}
        id={`${id}-btn`}
        className="corr-btn corr-dropdown__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={`${id}-menu`}
        aria-label={ariaLabel || label}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onButtonKeyDown}
      >
        {icon ? (
          <span className="corr-dropdown__ico" aria-hidden="true">
            <AdminTopNavIcon name={icon} />
          </span>
        ) : null}
        <span>{label}</span>
        <span className="corr-dropdown__caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div
          className="corr-dropdown__menu"
          id={`${id}-menu`}
          role="menu"
          aria-labelledby={`${id}-btn`}
        >
          {items.map((item, idx) => {
            const cls = `corr-dropdown__item${item.active ? " is-active" : ""}${item.danger ? " is-danger" : ""}`;
            const inner = (
              <>
                <span className="corr-dropdown__ico" aria-hidden="true">
                  <AdminTopNavIcon name={item.icon || "file-text"} />
                </span>
                <span>{item.label}</span>
              </>
            );
            const shared = {
              role: "menuitem",
              className: cls,
              tabIndex: item.disabled ? -1 : 0,
              "aria-disabled": item.disabled || undefined,
              "aria-current": item.active ? "page" : undefined,
              onKeyDown: (e) => onItemKeyDown(e, idx),
            };
            return item.href ? (
              <a
                key={item.key}
                {...shared}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                href={item.href}
                onClick={(e) => {
                  if (item.disabled) {
                    e.preventDefault();
                    return;
                  }
                  close();
                }}
              >
                {inner}
              </a>
            ) : (
              <button
                key={item.key}
                {...shared}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                disabled={item.disabled}
                onClick={() => activate(item)}
              >
                {inner}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
