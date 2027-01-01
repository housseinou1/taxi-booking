import React, { useEffect, useMemo, useState } from "react";

import { takePhoto, pickFromGallery } from "../../native/camera";
import { getDocumentDisplayStatus } from "../deliveryDocumentReview";
import { tr } from "../../i18nText";
import {
  analyzeNationalIdImageFile,
  dataUrlToFile,
  isNationalIdSideKey,
} from "../nationalIdImageQuality";

const STATUS_LABELS = {
  approved: "Approved",
  pending_review: "Pending review",
  uploaded: "Uploaded",
  rejected: "Rejected",
  expired: "Expired",
  missing: "Not uploaded",
  replacement_required: "Replacement required",
};

/**
 * National ID front/back capture with camera + gallery and quality indicators.
 * Green check only after quality analysis passes — not on file selection alone.
 */
export default function DeliveryNationalIdCaptureCard({
  docType,
  uploaded,
  isUploading,
  uploadProgress = 0,
  disabled,
  onUploadFile,
  readOnly = false,
}) {
  const [previewUrl, setPreviewUrl] = useState("");
  const [quality, setQuality] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [localError, setLocalError] = useState("");
  const [pendingFile, setPendingFile] = useState(null);

  const displayStatus = getDocumentDisplayStatus(uploaded);
  const isIdSide = isNationalIdSideKey(docType.key) || docType.key === "national_id";

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const qualityClass = useMemo(() => {
    if (!quality) return "";
    return quality.passed ? "is-pass" : "is-fail";
  }, [quality]);

  const resetLocal = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setQuality(null);
    setPendingFile(null);
    setLocalError("");
  };

  const runQuality = async (file) => {
    setAnalyzing(true);
    setLocalError("");
    try {
      const result = await analyzeNationalIdImageFile(file);
      const url = URL.createObjectURL(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(url);
      setQuality(result);
      setPendingFile(result.passed ? file : null);
      if (!result.passed) {
        setLocalError(result.messages[0] || tr("ui.photo_did_not_pass_quality_checks", "Photo did not pass quality checks."));
      }
      return result;
    } catch {
      setQuality({ passed: false, messages: ["Could not analyze this photo."] });
      setPendingFile(null);
      setLocalError(tr("ui.could_not_analyze_this_photo_please_try_again", "Could not analyze this photo. Please try again."));
      return { passed: false };
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCamera = async () => {
    if (disabled || isUploading || analyzing) return;
    const photo = await takePhoto();
    if (!photo?.dataUrl) return;
    const file = dataUrlToFile(photo.dataUrl, `${docType.key}.jpg`);
    await runQuality(file);
  };

  const handleGallery = async () => {
    if (disabled || isUploading || analyzing) return;
    const photo = await pickFromGallery();
    if (!photo?.dataUrl) return;
    const file = dataUrlToFile(photo.dataUrl, `${docType.key}.jpg`);
    await runQuality(file);
  };

  const handleSubmit = async () => {
    if (!pendingFile || !quality?.passed || !onUploadFile) return;
    await onUploadFile(docType.key, pendingFile);
    resetLocal();
  };

  if (!isIdSide) return null;

  if (readOnly || (uploaded?.status === "approved" && !pendingFile && !quality)) {
    return (
      <article className="delivery-courier-doc-card delivery-national-id-card">
        <div className="delivery-courier-doc-card__header">
          <div>
            <strong>{docType.label}</strong>
            <span className="delivery-courier-doc-card__badge is-approved">
              {STATUS_LABELS.approved}
            </span>
          </div>
        </div>
        <p className="delivery-national-id-card__quality is-pass" role="status">
          <span aria-hidden="true">✓</span>{tr("ui.approved_national_id_on_file_no_re_upload_required", "Approved National ID on file. No re-upload required.")}</p>
      </article>
    );
  }

  return (
    <article
      className={`delivery-courier-doc-card delivery-national-id-card ${
        isUploading ? "is-uploading" : ""
      }`}
    >
      <div className="delivery-courier-doc-card__header">
        <div>
          <strong>{docType.label}</strong>
          <span
            className={`delivery-courier-doc-card__badge ${
              displayStatus === "approved"
                ? "is-approved"
                : displayStatus === "pending_review"
                  ? "is-pending"
                  : displayStatus === "rejected"
                    ? "is-rejected"
                    : "is-missing"
            }`}
          >
            {STATUS_LABELS[displayStatus] || displayStatus}
          </span>
        </div>
      </div>

      {uploaded?.status === "rejected" && uploaded.rejection_reason ? (
        <p className="delivery-courier-doc-card__reason">{uploaded.rejection_reason}</p>
      ) : null}

      <p className="delivery-courier-doc-card__hint">{tr("ui.use_the_camera_or_gallery_both_sides_must_be_clear_before_su", "Use the camera or gallery. Both sides must be clear before submission.")}</p>

      <div className="delivery-national-id-card__actions">
        <button
          type="button"
          className="delivery-uber__btn delivery-uber__btn--sm"
          disabled={disabled || isUploading || analyzing}
          onClick={handleCamera}
        >{tr("ui.camera", "Camera")}</button>
        <button
          type="button"
          className="delivery-uber__btn delivery-uber__btn--sm"
          disabled={disabled || isUploading || analyzing}
          onClick={handleGallery}
        >{tr("ui.gallery", "Gallery")}</button>
        {quality ? (
          <button
            type="button"
            className="delivery-uber__btn delivery-uber__btn--sm"
            disabled={disabled || isUploading || analyzing}
            onClick={resetLocal}
          >{tr("ui.retake", "Retake")}</button>
        ) : null}
      </div>

      {analyzing ? <p className="delivery-courier-doc-card__hint">{tr("ui.checking_photo_quality", "Checking photo quality…")}</p> : null}

      {previewUrl ? (
        <div className="delivery-courier-doc-card__preview">
          <img src={previewUrl} alt={`${docType.label} preview`} />
        </div>
      ) : null}

      {quality ? (
        <p className={`delivery-national-id-card__quality ${qualityClass}`} role="status">
          <span aria-hidden="true">{quality.passed ? "✓" : "✕"}</span>{" "}
          {quality.passed
            ? "Photo is clear and readable."
            : quality.messages[0] || tr("ui.photo_did_not_pass_quality_checks", "Photo did not pass quality checks.")}
        </p>
      ) : null}

      {localError && !quality?.passed ? (
        <p className="delivery-courier-doc-card__reason">{localError}</p>
      ) : null}

      {isUploading ? (
        <div className="delivery-courier-doc-card__progress" aria-label={tr("ui.upload_progress", "Upload progress")}>
          <div
            className="delivery-courier-doc-card__progress-bar"
            style={{ width: `${Math.max(uploadProgress, 8)}%` }}
          />
        </div>
      ) : null}

      <button
        type="button"
        className="delivery-uber__cta"
        style={{ marginTop: 10 }}
        disabled={disabled || isUploading || analyzing || !quality?.passed || !pendingFile}
        onClick={handleSubmit}
      >
        {isUploading ? "Uploading…" : "Submit for review"}
      </button>
    </article>
  );
}
