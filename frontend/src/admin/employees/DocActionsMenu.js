import React, { useEffect, useRef, useState } from "react";

// Permanent deletion is restricted to letters that never became official
// (drafts and pending submissions). Everything else — approved, signed,
// issued, archived and previously cancelled — goes through the
// CEO-authorized void flow: never a hard delete.
const DELETABLE = new Set(["draft", "pending_approval"]);
const VOIDABLE = new Set(["approved", "signed", "issued", "archived", "cancelled"]);
const SHAREABLE = new Set(["issued", "archived"]);

/**
 * Single professional "Actions" dropdown for a correspondence document row.
 *
 * - One compact trigger per row; only one menu open at a time (parent passes
 *   openMenu/setOpenMenu keyed by doc id).
 * - Fixed-position menu anchored to the trigger — never clipped by the
 *   horizontally scrolling table; flips up near the viewport bottom and
 *   aligns to the inline-end edge (RTL-safe).
 * - "Modifier" routes editable documents to the correspondence editor;
 *   locked (issued/archived/cancelled) documents get "Corriger / annuler"
 *   which opens the same detail page where the authorized correction,
 *   cancellation or replacement workflow lives.
 * - "Supprimer" is red, divider-separated, only shown for deletable drafts,
 *   and requires the confirmation dialog (title + reference shown).
 */
export default function DocActionsMenu({
  doc,
  canEdit,
  canVoid,
  t,
  busy,
  openMenu,
  setOpenMenu,
  onPreview,
  onDownloadPdf,
  onDownloadWord,
  onPrint,
  onCopyRef,
  onShare,
  onDeleted,
}) {
  const [pos, setPos] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidConfirmed, setVoidConfirmed] = useState(false);
  const rootRef = useRef(null);
  const open = openMenu === doc.id;
  const isVoid = VOIDABLE.has(doc.status);

  const close = () => setOpenMenu(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") close();
    };
    const onDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) close();
    };
    const onScroll = () => close();
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("scroll", onScroll, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = () => {
    if (open) {
      close();
      return;
    }
    const rect = rootRef.current?.getBoundingClientRect();
    if (rect) {
      const menuHeight = 340;
      const flipUp = rect.bottom + menuHeight > window.innerHeight - 12;
      setPos({
        top: flipUp ? undefined : rect.bottom + 4,
        bottom: flipUp ? window.innerHeight - rect.top + 4 : undefined,
        inlineEnd: window.innerWidth - rect.right,
      });
    }
    setOpenMenu(doc.id);
  };

  const run = (fn) => () => {
    close();
    if (fn) fn(doc);
  };

  const items = [];
  items.push({ key: "preview", icon: "👁", label: t("rcPreview"), onClick: run(() => onPreview(doc)) });
  if (canEdit) {
    items.push({
      key: "edit",
      icon: doc.locked ? "🛠" : "✏️",
      label: doc.locked ? t("rcCorrectWorkflow") : t("rcEdit"),
      onClick: run(() => {
        window.location.href = `/admin/correspondence/${doc.id}`;
      }),
    });
  }
  items.push({ key: "pdf", icon: "📄", label: t("rcDownloadPdf"), onClick: run(() => onDownloadPdf(doc)) });
  items.push({ key: "word", icon: "📝", label: t("rcDownloadWordFull"), onClick: run(() => onDownloadWord(doc)) });
  items.push({ key: "print", icon: "🖨", label: t("rcPrint"), onClick: run(() => onPrint(doc)) });
  items.push({ key: "copy", icon: "📋", label: t("rcCopyRef"), onClick: run(() => onCopyRef(doc)) });
  if (SHAREABLE.has(doc.status)) {
    items.push({ key: "share", icon: "🔗", label: t("rcShare"), onClick: run(() => onShare(doc)) });
  }
  const deletable =
    (canEdit && DELETABLE.has(doc.status)) || (canVoid && VOIDABLE.has(doc.status));
  if (deletable) {
    items.push({ key: "__divider", divider: true });
    items.push({
      key: "delete",
      icon: "🗑",
      label: t("rcDelete"),
      danger: true,
      onClick: () => {
        close();
        setConfirming(true);
      },
    });
  }

  return (
    <div className="hr-act" ref={rootRef}>
      <button
        type="button"
        className="hr-act__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={Boolean(busy)}
        onClick={toggle}
      >
        {t("rcMenuActions")} <span className="hr-act__caret" aria-hidden>▾</span>
      </button>
      {open && pos ? (
        <div
          className="hr-act__menu"
          role="menu"
          style={{
            position: "fixed",
            top: pos.top,
            bottom: pos.bottom,
            insetInlineEnd: pos.inlineEnd,
          }}
        >
          {items.map((item) =>
            item.divider ? (
              <div key={item.key} className="hr-act__divider" role="separator" />
            ) : (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                className={`hr-act__item ${item.danger ? "hr-act__item--danger" : ""}`}
                onClick={item.onClick}
              >
                <span className="hr-act__icon" aria-hidden>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            )
          )}
        </div>
      ) : null}
      {confirming ? (
        <div className="hr-act__backdrop" role="presentation" onClick={() => setConfirming(false)}>
          <div
            className="hr-act__dialog"
            role="alertdialog"
            aria-modal="true"
            aria-label={isVoid ? t("rcVoidTitle") : t("rcDeleteTitle")}
            onClick={(event) => event.stopPropagation()}
          >
            <h3 className="hr-act__dialog-title">
              {isVoid ? t("rcVoidTitle") : t("rcDeleteTitle")}
            </h3>
            <p className="hr-act__dialog-text">
              {isVoid ? t("rcVoidMsg") : t("rcDeleteMsg")}
            </p>
            <div className="hr-act__dialog-doc">
              <strong>{doc.subject || "—"}</strong>
              <span className="hr-reg__ref">{doc.reference}</span>
            </div>
            {isVoid ? (
              <>
                <label className="hr-act__field">
                  <span>{t("rcVoidReason")}</span>
                  <textarea
                    className="hr-act__reason"
                    rows={3}
                    value={voidReason}
                    placeholder={t("rcVoidReasonPh")}
                    onChange={(event) => setVoidReason(event.target.value)}
                  />
                </label>
                <label className="hr-act__confirm">
                  <input
                    type="checkbox"
                    checked={voidConfirmed}
                    onChange={(event) => setVoidConfirmed(event.target.checked)}
                  />
                  <span>{t("rcVoidConfirm")}</span>
                </label>
              </>
            ) : null}
            <div className="hr-act__dialog-actions">
              <button
                type="button"
                className="yala-hr__btn yala-hr__btn--ghost"
                onClick={() => setConfirming(false)}
              >
                {t("rcCancel")}
              </button>
              <button
                type="button"
                className="yala-hr__btn yala-hr__btn--danger"
                disabled={
                  busy === `delete-${doc.id}` ||
                  (isVoid && (!voidReason.trim() || !voidConfirmed))
                }
                onClick={async () => {
                  await onDeleted(
                    doc,
                    isVoid ? { voided: true, reason: voidReason.trim() } : undefined
                  );
                  setConfirming(false);
                  setVoidReason("");
                  setVoidConfirmed(false);
                }}
              >
                {busy === `delete-${doc.id}` ? "…" : t("rcDelete")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
