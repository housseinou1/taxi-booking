import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  archiveDocument,
  fetchDocumentPdf,
  fetchDocuments,
  fetchSigningAssets,
  signDocument,
  uploadDocument,
  uploadSignature,
  versionFileUrl,
} from "./ceoSignatureApi";
import "./CeoSignatureStampCenter.css";
import { tr } from "../../i18nText";

let pdfjsLib = null;
async function loadPdfjs() {
  if (!pdfjsLib) {
    pdfjsLib = await import("pdfjs-dist");
    pdfjsLib.GlobalWorkerOptions.workerSrc = `${process.env.PUBLIC_URL || ""}/pdf.worker.min.mjs`;
  }
  return pdfjsLib;
}

const CATEGORIES = [
  "correspondence",
  "contract",
  "employee",
  "driver",
  "academy",
  "authorization",
  "other",
];

const TABS = ["pending", "sign", "completed", "settings", "history"];

const DEFAULT_SIG_SIZE = { w: 0.28, h: 0.12 };
const DEFAULT_STAMP_SIZE = { w: 0.32, h: 0.32 };

function newPlacement(asset, page) {
  const size = asset.kind === "stamp" ? DEFAULT_STAMP_SIZE : DEFAULT_SIG_SIZE;
  return {
    key: `${asset.kind}-${Date.now()}`,
    asset_id: asset.id,
    kind: asset.kind,
    image_url: asset.image_url,
    page,
    x: 0.5 - size.w / 2,
    y: 0.65,
    width: size.w,
    height: size.h,
  };
}

/* ── Draggable / resizable overlay on a rendered page ─────────────────── */
function PlacementOverlay({ placement, pageEl, onChange, onRemove }) {
  const ref = useRef(null);
  const drag = useRef(null);

  const toFrac = (px, total) => Math.min(1, Math.max(0, px / total));

  const startDrag = (e, mode) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = pageEl.getBoundingClientRect();
    drag.current = {
      mode,
      sx: e.clientX,
      sy: e.clientY,
      ox: placement.x * rect.width,
      oy: placement.y * rect.height,
      ow: placement.width * rect.width,
      oh: placement.height * rect.height,
      rect,
    };
    const move = (ev) => {
      const d = drag.current;
      if (!d) return;
      const dx = ev.clientX - d.sx;
      const dy = ev.clientY - d.sy;
      if (d.mode === "move") {
        onChange({
          ...placement,
          x: Math.min(1 - placement.width, Math.max(0, toFrac(d.ox + dx, d.rect.width))),
          y: Math.min(1 - placement.height, Math.max(0, toFrac(d.oy + dy, d.rect.height))),
        });
      } else {
        const nw = Math.max(40, d.ow + dx);
        const nh = Math.max(40, d.oh + dy);
        onChange({
          ...placement,
          width: Math.min(1 - placement.x, toFrac(nw, d.rect.width)),
          height: Math.min(1 - placement.y, toFrac(nh, d.rect.height)),
        });
      }
    };
    const up = () => {
      drag.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div
      ref={ref}
      className={`ceo-sig-overlay ceo-sig-overlay--${placement.kind}`}
      style={{
        left: `${placement.x * 100}%`,
        top: `${placement.y * 100}%`,
        width: `${placement.width * 100}%`,
        height: `${placement.height * 100}%`,
      }}
      onPointerDown={(e) => startDrag(e, "move")}
      data-testid={`overlay-${placement.kind}`}
    >
      <img src={placement.image_url} alt={placement.kind} draggable={false} />
      <button
        type="button"
        className="ceo-sig-overlay-remove"
        onClick={(e) => {
          e.stopPropagation();
          onRemove(placement.key);
        }}
        aria-label="Remove"
      >
        ×
      </button>
      <span
        className="ceo-sig-overlay-handle"
        onPointerDown={(e) => startDrag(e, "resize")}
      />
    </div>
  );
}

/* ── PDF page rendered to canvas ──────────────────────────────────────── */
function PdfPage({ pdf, pageNo, overlays, onOverlayChange, onOverlayRemove }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const page = await pdf.getPage(pageNo);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = "100%";
      canvas.style.height = "auto";
      await page.render({ canvasContext: ctx, viewport }).promise;
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [pdf, pageNo]);

  return (
    <div className="ceo-sig-page" ref={wrapRef} data-testid={`pdf-page-${pageNo}`}>
      <canvas ref={canvasRef} />
      {ready &&
        overlays
          .filter((p) => p.page === pageNo)
          .map((p) => (
            <PlacementOverlay
              key={p.key}
              placement={p}
              pageEl={wrapRef.current}
              onChange={onOverlayChange}
              onRemove={onOverlayRemove}
            />
          ))}
      <div className="ceo-sig-page-num">Page {pageNo}</div>
    </div>
  );
}

/* ── Main component ───────────────────────────────────────────────────── */
export default function CeoSignatureStampCenter() {
  const { t } = useTranslation();
  const [tab, setTab] = useState("pending");
  const [assets, setAssets] = useState({ stamp: null, signature: null });
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [notice, setNotice] = useState("");

  // sign & stamp workspace
  const [activeDoc, setActiveDoc] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [pdfError, setPdfError] = useState("");
  const [placements, setPlacements] = useState([]);
  const [confirmation, setConfirmation] = useState("");
  const [signing, setSigning] = useState(false);

  // upload form
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadCategory, setUploadCategory] = useState("correspondence");
  const uploadFileRef = useRef(null);
  const sigFileRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [a, docs] = await Promise.all([fetchSigningAssets(), fetchDocuments()]);
      setAssets(a);
      setDocuments(docs);
    } catch (e) {
      if (e?.response?.status === 403) setDenied(true);
      else setError(e?.response?.data?.detail || e.message || tr("ui.failed_to_load", "Failed to load"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openForSigning = async (doc) => {
    setActiveDoc(doc);
    setPlacements([]);
    setConfirmation("");
    setPdfError("");
    setPdf(null);
    setTab("sign");
    try {
      const lib = await loadPdfjs();
      const blob = await fetchDocumentPdf(doc.id);
      const task = lib.getDocument({ data: await blob.arrayBuffer() });
      setPdf(await task.promise);
    } catch (e) {
      setPdfError("Could not load the PDF preview.");
    }
  };

  const addPlacement = (kind) => {
    const asset = assets[kind];
    if (!asset) return;
    const page = placements.length ? placements[placements.length - 1].page : 1;
    setPlacements((ps) => [...ps, newPlacement(asset, page)]);
  };

  const updatePlacement = (next) =>
    setPlacements((ps) => ps.map((p) => (p.key === next.key ? next : p)));

  const removePlacement = (key) =>
    setPlacements((ps) => ps.filter((p) => p.key !== key));

  const moveToPage = (key, page) =>
    setPlacements((ps) =>
      ps.map((p) =>
        p.key === key ? { ...p, page: Math.min(pdf?.numPages || 1, Math.max(1, page)) } : p
      )
    );

  const doSign = async () => {
    setSigning(true);
    setError("");
    try {
      await signDocument(activeDoc.id, {
        placements: placements.map(({ asset_id, page, x, y, width, height }) => ({
          asset_id,
          page,
          x,
          y,
          width,
          height,
        })),
        confirmation,
      });
      setNotice(`"${activeDoc.title}" signed and saved.`);
      setActiveDoc(null);
      setPdf(null);
      setPlacements([]);
      setTab("completed");
      await load();
    } catch (e) {
      setError(e?.response?.data?.detail || tr("ui.signing_failed", "Signing failed."));
    } finally {
      setSigning(false);
    }
  };

  const doUploadDoc = async (e) => {
    e.preventDefault();
    const file = uploadFileRef.current?.files?.[0];
    if (!file || !uploadTitle.trim()) {
      setError("Document title and PDF file are required.");
      return;
    }
    try {
      await uploadDocument({ title: uploadTitle.trim(), category: uploadCategory, file });
      setUploadTitle("");
      uploadFileRef.current.value = "";
      setNotice("Document uploaded.");
      await load();
    } catch (e2) {
      setError(e2?.response?.data?.detail || tr("ui.upload_failed", "Upload failed."));
    }
  };

  const doUploadSignature = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadSignature(file);
      setNotice("Signature updated.");
      await load();
    } catch (e2) {
      setError(e2?.response?.data?.detail || tr("ui.signature_upload_failed", "Signature upload failed."));
    }
  };

  const doArchive = async (doc) => {
    try {
      await archiveDocument(doc.id);
      await load();
    } catch (e) {
      setError(e?.response?.data?.detail || tr("ui.archive_failed", "Archive failed."));
    }
  };

  if (denied) {
    return (
      <div className="ceo-sig denied" data-testid="ceo-sig-denied">
        <h2>{t("ceoSig.title", "CEO Signature & Official Stamp")}</h2>
        <p>{t("ceoSig.denied", "CEO access required.")}</p>
      </div>
    );
  }

  const pending = documents.filter((d) => d.status === "pending");
  const signed = documents.filter((d) => d.status === "signed");
  const history = documents
    .flatMap((d) =>
      (d.signed_versions || []).map((v) => ({ doc: d, v }))
    )
    .sort((a, b) => (a.v.signed_at < b.v.signed_at ? 1 : -1));

  return (
    <div className="ceo-sig" data-testid="ceo-sig-center">
      <header className="ceo-sig-header">
        <div>
          <h2>{t("ceoSig.title", "CEO Signature & Official Stamp")}</h2>
          <p className="ceo-sig-sub">
            {t(
              "ceoSig.subtitle",
              "Apply the official YALA Technologies stamp and CEO signature to documents."
            )}
          </p>
        </div>
        {assets.stamp && (
          <img
            className="ceo-sig-stamp-badge"
            src={assets.stamp.image_url}
            alt="Official CEO Stamp"
            data-testid="stamp-badge"
          />
        )}
      </header>

      <nav className="ceo-sig-tabs">
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            className={`ceo-sig-tab ${tab === k ? "active" : ""}`}
            onClick={() => setTab(k)}
            data-testid={`tab-${k}`}
          >
            {t(`ceoSig.tab.${k}`, k[0].toUpperCase() + k.slice(1))}
          </button>
        ))}
      </nav>

      {notice && (
        <div className="ceo-sig-notice" role="status">
          {notice}
          <button type="button" onClick={() => setNotice("")}>×</button>
        </div>
      )}
      {error && (
        <div className="ceo-sig-error" role="alert">
          {error}
          <button type="button" onClick={() => setError("")}>×</button>
        </div>
      )}
      {loading && <div className="ceo-sig-loading">{t("common.loading", "Loading…")}</div>}

      {/* ── Pending documents ── */}
      {!loading && tab === "pending" && (
        <section data-testid="panel-pending">
          <form className="ceo-sig-upload" onSubmit={doUploadDoc}>
            <input
              type="text"
              placeholder={t("ceoSig.docTitle", "Document title")}
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
            />
            <select
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`ceoSig.cat.${c}`, c)}
                </option>
              ))}
            </select>
            <input ref={uploadFileRef} type="file" accept="application/pdf" />
            <button type="submit" className="ceo-sig-btn primary">
              {t("ceoSig.upload", "Upload PDF")}
            </button>
          </form>

          {pending.length === 0 ? (
            <div className="ceo-sig-empty" data-testid="pending-empty">
              {t("ceoSig.noPending", "No documents awaiting signature.")}
            </div>
          ) : (
            <ul className="ceo-sig-doclist">
              {pending.map((d) => (
                <li key={d.id} className="ceo-sig-doc">
                  <div className="ceo-sig-doc-info">
                    <strong>{d.title}</strong>
                    <span className="ceo-sig-doc-meta">
                      {t(`ceoSig.cat.${d.category}`, d.category)} ·{" "}
                      {new Date(d.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="ceo-sig-doc-actions">
                    <button
                      type="button"
                      className="ceo-sig-btn primary"
                      onClick={() => openForSigning(d)}
                    >
                      {t("ceoSig.openSign", "Sign & Stamp")}
                    </button>
                    <button
                      type="button"
                      className="ceo-sig-btn danger"
                      onClick={() => doArchive(d)}
                    >
                      {t("ceoSig.archive", "Archive")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ── Sign & Stamp workspace ── */}
      {tab === "sign" && (
        <section data-testid="panel-sign">
          {!activeDoc ? (
            <div className="ceo-sig-empty">
              {t("ceoSig.pickDoc", "Choose a pending document to sign.")}
              {pending.length > 0 && (
                <ul className="ceo-sig-doclist">
                  {pending.map((d) => (
                    <li key={d.id} className="ceo-sig-doc">
                      <strong>{d.title}</strong>
                      <button
                        type="button"
                        className="ceo-sig-btn primary"
                        onClick={() => openForSigning(d)}
                      >
                        {t("ceoSig.openSign", "Sign & Stamp")}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="ceo-sig-workspace">
              <div className="ceo-sig-toolbar">
                <h3>{activeDoc.title}</h3>
                <div className="ceo-sig-toolbar-actions">
                  <button
                    type="button"
                    className="ceo-sig-btn"
                    disabled={!assets.signature}
                    onClick={() => addPlacement("signature")}
                    data-testid="add-signature"
                  >
                    {t("ceoSig.addSignature", "Add Signature")}
                  </button>
                  <button
                    type="button"
                    className="ceo-sig-btn"
                    disabled={!assets.stamp}
                    onClick={() => addPlacement("stamp")}
                    data-testid="add-stamp"
                  >
                    {t("ceoSig.addStamp", "Add Stamp")}
                  </button>
                  <button
                    type="button"
                    className="ceo-sig-btn"
                    disabled={!assets.signature || !assets.stamp}
                    onClick={() => {
                      addPlacement("signature");
                      addPlacement("stamp");
                    }}
                    data-testid="add-both"
                  >
                    {t("ceoSig.signAndStamp", "Sign & Stamp")}
                  </button>
                </div>
              </div>

              {placements.length > 0 && (
                <div className="ceo-sig-placements">
                  {placements.map((p) => (
                    <div key={p.key} className="ceo-sig-placement-row">
                      <span className={`ceo-sig-kind ${p.kind}`}>{p.kind}</span>
                      <label>
                        {t("ceoSig.page", "Page")}:
                        <input
                          type="number"
                          min="1"
                          max={pdf?.numPages || 1}
                          value={p.page}
                          onChange={(e) =>
                            moveToPage(p.key, parseInt(e.target.value, 10) || 1)
                          }
                        />
                      </label>
                      <button type="button" onClick={() => removePlacement(p.key)}>
                        {t("ceoSig.remove", "Remove")}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {pdfError && <div className="ceo-sig-error">{pdfError}</div>}
              {!pdf && !pdfError && (
                <div className="ceo-sig-loading">{t("ceoSig.loadingPdf", "Loading PDF…")}</div>
              )}

              <div className="ceo-sig-pages">
                {pdf &&
                  Array.from({ length: pdf.numPages }, (_, i) => i + 1).map((n) => (
                    <PdfPage
                      key={n}
                      pdf={pdf}
                      pageNo={n}
                      overlays={placements}
                      onOverlayChange={updatePlacement}
                      onOverlayRemove={removePlacement}
                    />
                  ))}
              </div>

              <div className="ceo-sig-confirm">
                <p>
                  {t(
                    "ceoSig.confirmPrompt",
                    'Type "I confirm" to permanently apply the signature and stamp.'
                  )}
                </p>
                <input
                  type="text"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  placeholder="I confirm"
                  data-testid="confirm-input"
                />
                <button
                  type="button"
                  className="ceo-sig-btn primary"
                  disabled={signing || placements.length === 0 || !/i confirm/i.test(confirmation)}
                  onClick={doSign}
                  data-testid="finalize-btn"
                >
                  {signing
                    ? t("ceoSig.signing", "Signing…")
                    : t("ceoSig.finalize", "Apply & Save Final PDF")}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ── Completed documents ── */}
      {!loading && tab === "completed" && (
        <section data-testid="panel-completed">
          {signed.length === 0 ? (
            <div className="ceo-sig-empty" data-testid="completed-empty">
              {t("ceoSig.noSigned", "No signed documents yet.")}
            </div>
          ) : (
            <ul className="ceo-sig-doclist">
              {signed.map((d) => (
                <li key={d.id} className="ceo-sig-doc">
                  <div className="ceo-sig-doc-info">
                    <strong>{d.title}</strong>
                    <span className="ceo-sig-doc-meta">
                      {(d.signed_versions || []).length}{" "}
                      {t("ceoSig.versions", "signed version(s)")}
                    </span>
                  </div>
                  <div className="ceo-sig-doc-actions">
                    {(d.signed_versions || []).slice(0, 1).map((v) => (
                      <a
                        key={v.id}
                        className="ceo-sig-btn"
                        href={versionFileUrl(d.id, v.id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t("ceoSig.download", "Download PDF")}
                      </a>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ── Signature & Stamp settings ── */}
      {tab === "settings" && (
        <section data-testid="panel-settings" className="ceo-sig-settings">
          <div className="ceo-sig-card">
            <h3>{t("ceoSig.yourSignature", "Your Handwritten Signature")}</h3>
            {assets.signature ? (
              <img
                className="ceo-sig-asset-preview"
                src={assets.signature.image_url}
                alt="CEO signature"
              />
            ) : (
              <p className="ceo-sig-empty">
                {t("ceoSig.noSignature", "No signature uploaded yet.")}
              </p>
            )}
            <label className="ceo-sig-btn">
              {t("ceoSig.uploadSignature", "Upload signature image")}
              <input
                ref={sigFileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={doUploadSignature}
                data-testid="signature-upload"
              />
            </label>
          </div>
          <div className="ceo-sig-card">
            <h3>{t("ceoSig.officialStamp", "Official CEO Stamp")}</h3>
            {assets.stamp && (
              <img
                className="ceo-sig-asset-preview stamp"
                src={assets.stamp.image_url}
                alt="Official CEO Stamp"
              />
            )}
            <p className="ceo-sig-doc-meta">
              {t(
                "ceoSig.stampNote",
                "Approved design — YALA Technologies · Mauritania. English and Arabic."
              )}
            </p>
          </div>
        </section>
      )}

      {/* ── History ── */}
      {!loading && tab === "history" && (
        <section data-testid="panel-history">
          {history.length === 0 ? (
            <div className="ceo-sig-empty" data-testid="history-empty">
              {t("ceoSig.noHistory", "No signing history yet.")}
            </div>
          ) : (
            <table className="ceo-sig-table">
              <thead>
                <tr>
                  <th>{t("ceoSig.thDoc", "Document")}</th>
                  <th>{t("ceoSig.thSignedAt", "Signed at")}</th>
                  <th>{t("ceoSig.thSignedBy", "Signed by")}</th>
                  <th>{t("ceoSig.thPlacements", "Placements")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {history.map(({ doc, v }) => (
                  <tr key={v.id}>
                    <td>{doc.title}</td>
                    <td>{new Date(v.signed_at).toLocaleString()}</td>
                    <td>{v.signed_by || "—"}</td>
                    <td>
                      {(v.placements || [])
                        .map((p) => `${p.kind}@p${p.page}`)
                        .join(", ")}
                    </td>
                    <td>
                      <a
                        className="ceo-sig-btn"
                        href={versionFileUrl(doc.id, v.id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t("ceoSig.download", "PDF")}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}
