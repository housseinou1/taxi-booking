import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { isImageMime, isPdfMime, normalizeDocumentBlob, readBlobBuffer } from "./documentBlob";
import "../../i18n";
import "./SecureDocumentViewer.css";

let pdfjsLib = null;
async function loadPdfjs() {
  if (!pdfjsLib) {
    pdfjsLib = await import("pdfjs-dist");
    pdfjsLib.GlobalWorkerOptions.workerSrc = `${process.env.PUBLIC_URL || ""}/pdf.worker.min.mjs`;
  }
  return pdfjsLib;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export default function SecureDocumentViewer({
  open,
  items = [],
  index = 0,
  onClose,
  onIndexChange,
}) {
  const { t } = useTranslation();
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const [current, setCurrent] = useState(index);
  const [blob, setBlob] = useState(null);
  const [objectUrl, setObjectUrl] = useState("");
  const [mime, setMime] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);

  const item = items[current] || null;
  const title = item?.label || t("driverDocuments.viewer.title", { defaultValue: "Document preview" });

  useEffect(() => {
    setCurrent(index);
  }, [index, open]);

  useEffect(() => {
    if (!open || !item?.loadBlob) {
      setBlob(null);
      setMime("");
      setError("");
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    setZoom(1);
    setRotation(0);
    setPage(1);
    setPageCount(1);
    Promise.resolve()
      .then(() => item.loadBlob())
      .then((raw) => normalizeDocumentBlob(raw))
      .then((normalized) => {
        if (cancelled) return;
        setBlob(normalized);
        setMime(normalized.type);
      })
      .catch((err) => {
        if (!cancelled) {
          setBlob(null);
          setError(err?.message || t("driverDocuments.accessError"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, item, t]);

  useEffect(() => {
    if (!blob) {
      setObjectUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(blob);
    setObjectUrl(url);
    return () => {
      if (typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(url);
    };
  }, [blob]);

  useEffect(() => {
    if (!open || !blob || !isPdfMime(mime) || !canvasRef.current) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        const pdf = await pdfjs.getDocument({ data: await readBlobBuffer(blob) }).promise;
        if (cancelled) return;
        setPageCount(pdf.numPages || 1);
        const safePage = clamp(page, 1, pdf.numPages || 1);
        const pdfPage = await pdf.getPage(safePage);
        const viewport = pdfPage.getViewport({ scale: zoom, rotation });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const context = canvas.getContext("2d");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await pdfPage.render({ canvasContext: context, viewport }).promise;
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || t("driverDocuments.viewer.pdfError", { defaultValue: "The PDF could not be displayed." }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, blob, mime, page, zoom, rotation, t]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose?.();
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // go is recreated each render; Escape/arrows only need the latest closer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, current, items.length]);

  const go = useCallback(
    (delta) => {
      if (!items.length) return;
      const next = clamp(current + delta, 0, items.length - 1);
      setCurrent(next);
      onIndexChange?.(next);
    },
    [current, items.length, onIndexChange]
  );

  const download = () => {
    if (!blob) return;
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = item?.downloadName || "document";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const toggleFullscreen = async () => {
    const node = rootRef.current;
    if (!node) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen?.();
      return;
    }
    await node.requestFullscreen?.();
  };

  const imageStyle = useMemo(
    () => ({
      transform: `scale(${zoom}) rotate(${rotation}deg)`,
    }),
    [zoom, rotation]
  );

  if (!open) return null;

  return createPortal(
    <div
      className="secure-doc-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      ref={rootRef}
    >
      <div className="secure-doc-viewer__toolbar">
        <h2 className="secure-doc-viewer__title">{title}</h2>
        <button type="button" className="secure-doc-viewer__btn" onClick={() => setZoom((value) => clamp(value - 0.25, 0.5, 3))}>
          {t("driverDocuments.viewer.zoomOut", { defaultValue: "Zoom out" })}
        </button>
        <button type="button" className="secure-doc-viewer__btn" onClick={() => setZoom((value) => clamp(value + 0.25, 0.5, 3))}>
          {t("driverDocuments.viewer.zoomIn", { defaultValue: "Zoom in" })}
        </button>
        <button type="button" className="secure-doc-viewer__btn" onClick={() => setRotation((value) => (value + 90) % 360)}>
          {t("driverDocuments.viewer.rotate", { defaultValue: "Rotate" })}
        </button>
        <button type="button" className="secure-doc-viewer__btn" onClick={toggleFullscreen}>
          {t("driverDocuments.viewer.fullscreen", { defaultValue: "Fullscreen" })}
        </button>
        {isPdfMime(mime) ? (
          <>
            <button type="button" className="secure-doc-viewer__btn" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
              {t("driverDocuments.viewer.previousPage", { defaultValue: "Previous page" })}
            </button>
            <span>
              {t("driverDocuments.viewer.page", {
                defaultValue: "Page {{page}} of {{pages}}",
                page,
                pages: pageCount,
              })}
            </span>
            <button type="button" className="secure-doc-viewer__btn" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>
              {t("driverDocuments.viewer.nextPage", { defaultValue: "Next page" })}
            </button>
          </>
        ) : null}
        <button type="button" className="secure-doc-viewer__btn" disabled={!blob} onClick={download}>
          {t("driverDocuments.review.download", { defaultValue: "Download" })}
        </button>
        <button type="button" className="secure-doc-viewer__btn secure-doc-viewer__btn--close" onClick={onClose}>
          {t("driverDocuments.close", { defaultValue: "Close" })}
        </button>
      </div>
      <div className="secure-doc-viewer__stage">
        {loading ? <p className="secure-doc-viewer__status">{t("driverDocuments.loading")}</p> : null}
        {error ? <p className="secure-doc-viewer__status" role="alert">{error}</p> : null}
        {!loading && !error && isImageMime(mime) && objectUrl ? (
          <img className="secure-doc-viewer__image" src={objectUrl} alt={title} style={imageStyle} />
        ) : null}
        {!loading && !error && isPdfMime(mime) ? (
          <canvas className="secure-doc-viewer__canvas" ref={canvasRef} />
        ) : null}
        {!loading && !error && blob && !isImageMime(mime) && !isPdfMime(mime) ? (
          <p className="secure-doc-viewer__status">
            {t("driverDocuments.viewer.unsupported", { defaultValue: "This file type can be downloaded for review." })}
          </p>
        ) : null}
      </div>
      <div className="secure-doc-viewer__footer">
        <button type="button" className="secure-doc-viewer__btn" disabled={current <= 0} onClick={() => go(-1)}>
          {t("driverDocuments.viewer.previousDocument", { defaultValue: "Previous document" })}
        </button>
        <span>
          {items.length
            ? t("driverDocuments.viewer.documentCount", {
                defaultValue: "{{current}} of {{total}}",
                current: current + 1,
                total: items.length,
              })
            : ""}
        </span>
        <button type="button" className="secure-doc-viewer__btn" disabled={current >= items.length - 1} onClick={() => go(1)}>
          {t("driverDocuments.viewer.nextDocument", { defaultValue: "Next document" })}
        </button>
      </div>
    </div>,
    document.body
  );
}
