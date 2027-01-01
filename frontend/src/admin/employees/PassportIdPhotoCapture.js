import React, { useEffect, useRef, useState } from "react";

import { InlineError } from "../components/library";
import { tr } from "../../i18nText";
import {
  PASSPORT_PHOTO_REQUIREMENTS,
  analyzePassportIdPhotoFile,
} from "./passportIdPhotoQuality";

const PHOTO_ACCEPT = "image/jpeg,image/png";

/**
 * Passport-style employee ID photo capture for registration / profile.
 * Upload or camera → quality analysis → preview with pass/fail → retake.
 * Quality checks do not verify identity.
 */
export default function PassportIdPhotoCapture({
  value = null,
  onChange,
  error = "",
  disabled = false,
  inputId = "emp-id-photo",
}) {
  const [previewUrl, setPreviewUrl] = useState("");
  const [quality, setQuality] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [localError, setLocalError] = useState("");
  const [camera, setCamera] = useState({ open: false, error: "", starting: false });
  const fileInputRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const previewRef = useRef(null);

  const revokePreview = () => {
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    }
  };

  useEffect(
    () => () => {
      revokePreview();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    },
    []
  );

  const clearPhoto = () => {
    revokePreview();
    setPreviewUrl("");
    setQuality(null);
    setLocalError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    onChange?.({ file: null, passed: false, quality: null });
  };

  const runQuality = async (file) => {
    if (!file) {
      clearPhoto();
      return;
    }
    setAnalyzing(true);
    setLocalError("");
    try {
      const result = await analyzePassportIdPhotoFile(file);
      revokePreview();
      const url = URL.createObjectURL(file);
      previewRef.current = url;
      setPreviewUrl(url);
      setQuality(result);
      if (!result.passed) {
        setLocalError(result.messages[0] || tr("ui.photo_needs_to_be_retaken", "Photo needs to be retaken."));
        onChange?.({ file: null, passed: false, quality: result });
      } else {
        onChange?.({ file, passed: true, quality: result });
      }
    } catch {
      setQuality({ passed: false, messages: ["Could not analyze this photo."] });
      setLocalError("Could not analyze this photo. Please retake it.");
      onChange?.({ file: null, passed: false, quality: null });
    } finally {
      setAnalyzing(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCamera({ open: false, error: "", starting: false });
  };

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera({
        open: false,
        starting: false,
        error: "This browser does not support camera capture. Upload an ID photo instead.",
      });
      return;
    }
    setCamera({ open: true, starting: true, error: "" });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      setCamera({ open: true, starting: false, error: "" });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      streamRef.current = null;
      setCamera({
        open: false,
        starting: false,
        error: "Camera unavailable or permission denied. Upload an ID photo instead.",
      });
    }
  };

  const capturePhoto = async () => {
    const video = videoRef.current;
    if (!video) return;
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    const canvas = document.createElement("canvas");
    // Prefer a portrait passport crop from the center of the frame.
    const targetAspect = 3 / 4; // width / height
    let cropW = width;
    let cropH = Math.round(cropW / targetAspect);
    if (cropH > height) {
      cropH = height;
      cropW = Math.round(cropH * targetAspect);
    }
    const sx = Math.max(0, Math.floor((width - cropW) / 2));
    const sy = Math.max(0, Math.floor((height - cropH) / 2));
    canvas.width = Math.max(480, cropW);
    canvas.height = Math.max(600, cropH);
    const context = canvas.getContext("2d");
    if (!context) {
      setCamera((prev) => ({ ...prev, error: "Could not capture the photo." }));
      return;
    }
    context.drawImage(video, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) {
      setCamera((prev) => ({ ...prev, error: "Could not capture the photo." }));
      return;
    }
    const file = new File([blob], "employee-id-photo.jpg", { type: "image/jpeg" });
    stopCamera();
    await runQuality(file);
  };

  const onFilePick = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await runQuality(file);
  };

  const showError = error || localError || camera.error;
  const passed = Boolean(quality?.passed && value);

  return (
    <div className={`emp-passport-photo ${showError ? "emp-passport-photo--error" : ""}`.trim()}>
      <div className="emp-passport-photo__label-row">
        <label htmlFor={inputId}>Passport-style ID photograph *</label>
        {passed ? (
          <span className="emp-passport-photo__pass" role="status">
            ✓ Photo quality checks passed
          </span>
        ) : null}
      </div>

      <p className="emp-note emp-note--tight">
        Photo quality checks evaluate clarity, lighting, framing, and resolution only. They do
        not verify identity.
      </p>

      <ul className="emp-passport-photo__rules">
        {PASSPORT_PHOTO_REQUIREMENTS.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>

      <div className="emp-passport-photo__preview-row">
        {previewUrl ? (
          <img
            className="emp-photo emp-photo--passport"
            src={previewUrl}
            alt="Passport-style ID photo preview"
          />
        ) : (
          <span className="emp-photo emp-photo--passport emp-photo__placeholder">
            No ID photo selected
          </span>
        )}

        <div className="emp-passport-photo__actions">
          <input
            id={inputId}
            ref={fileInputRef}
            name="id_photo"
            type="file"
            accept={PHOTO_ACCEPT}
            onChange={onFilePick}
            disabled={disabled || analyzing || camera.open}
            aria-required="true"
            aria-invalid={Boolean(showError)}
            className="emp-passport-photo__file-input"
          />
          <label
            htmlFor={inputId}
            className={`admin-lib-btn admin-lib-btn--ghost emp-passport-photo__file-label ${
              disabled || analyzing || camera.open ? "is-disabled" : ""
            }`.trim()}
          >
            Upload ID Photo
          </label>

          {!camera.open ? (
            <button
              type="button"
              className="admin-lib-btn admin-lib-btn--ghost"
              onClick={startCamera}
              disabled={disabled || analyzing}
            >
              Take ID Picture
            </button>
          ) : null}

          {previewUrl || value ? (
            <button
              type="button"
              className="admin-lib-btn admin-lib-btn--ghost"
              onClick={clearPhoto}
              disabled={disabled || analyzing || camera.open}
            >
              Retake / Clear
            </button>
          ) : null}

          {analyzing ? <p className="emp-note">Checking photo quality…</p> : null}
        </div>
      </div>

      {camera.open ? (
        <div className="emp-photo-camera">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video
            ref={videoRef}
            className="emp-photo-camera__video"
            autoPlay
            playsInline
            muted
            aria-label="Camera preview for passport-style ID photo"
          />
          <p className="emp-note emp-note--tight">
            Center your face. Keep head and shoulders in frame against a light background.
          </p>
          <div className="emp-form__actions">
            <button
              type="button"
              className="admin-lib-btn"
              onClick={capturePhoto}
              disabled={disabled || analyzing || camera.starting}
            >
              {camera.starting ? "Starting…" : "Capture ID Picture"}
            </button>
            <button
              type="button"
              className="admin-lib-btn admin-lib-btn--ghost"
              onClick={stopCamera}
              disabled={analyzing}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {quality && !quality.passed && quality.messages?.length ? (
        <ul className="emp-passport-photo__fail-list" role="alert">
          {quality.messages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      ) : null}

      {showError && !(quality && !quality.passed) ? <InlineError message={showError} /> : null}
      {showError && quality && !quality.passed && error ? <InlineError message={error} /> : null}
    </div>
  );
}
