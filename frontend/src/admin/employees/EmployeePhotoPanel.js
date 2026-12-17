import React, { useEffect, useRef, useState } from "react";

import { InlineError } from "../components/library";
import { useHrLang } from "./HrChrome";
import { fetchPhoto, uploadPhoto } from "./employeesApi";

const ACCEPT = "image/jpeg,image/png";

/**
 * Employee photograph view + upload/replace. Photos are fetched as
 * authenticated blobs, rendered via object URLs, and never persisted to
 * localStorage/sessionStorage. Object URLs are revoked on unmount and before
 * each refetch to avoid leaks.
 */
// Photo upload is an HR Staff capability (same tier as reading the profile),
// so the control is shown to any viewer who can reach this profile; 403 from
// the backend is still handled gracefully if the server disagrees.
export default function EmployeePhotoPanel({ employeeNumber, notify }) {
  const { t } = useHrLang();
  const tRef = useRef(t);
  tRef.current = t;
  const tt = (key) => tRef.current(key);
  const [objectUrl, setObjectUrl] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const urlRef = useRef(null);
  const fileInputRef = useRef(null);

  // Camera capture state (browser APIs only — no new dependency).
  const [camera, setCamera] = useState({ open: false, error: "", starting: false });
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const revoke = () => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  };

  const loadPhoto = async () => {
    // Capture the URL currently in use so it can be revoked once the new photo
    // is ready (or the fetch fails) — avoids a flicker-to-placeholder and
    // guarantees the previous object URL is released.
    const previous = urlRef.current;
    try {
      const response = await fetchPhoto(employeeNumber);
      const url = URL.createObjectURL(response.data);
      urlRef.current = url;
      setObjectUrl(url);
    } catch (err) {
      // 404 (none) / 403 (not permitted) → placeholder, no crash.
      urlRef.current = null;
      setObjectUrl(null);
    } finally {
      if (previous) URL.revokeObjectURL(previous);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      if (active) await loadPhoto();
    })();
    return () => {
      active = false;
      revoke();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employeeNumber]);

  const stopCamera = () => {
    // Always release the hardware: a live stream keeps the camera light on.
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCamera({ open: false, error: "", starting: false });
  };

  useEffect(
    () => () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    },
    []
  );

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera({
        open: false,
        starting: false,
        error: tt("ph_noCamera"),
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
    } catch (err) {
      streamRef.current = null;
      setCamera({
        open: false,
        starting: false,
        error: tt("ph_cameraDenied"),
      });
    }
  };

  const submitPhoto = async (file) => {
    setError("");
    setUploading(true);
    try {
      await uploadPhoto(employeeNumber, file);
      // Revoke the old object URL and refetch the new photo.
      await loadPhoto();
      notify?.({ tone: "success", message: tt("ph_updated") });
    } catch (err) {
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail;
      if (status === 403) {
        setError(tt("ph_noAuth"));
        notify?.("danger", tt("ph_noAuth"));
      } else if (status === 400) {
        setError(detail || tt("ph_invalid"));
      } else {
        setError(detail || err?.message || tt("ph_failed"));
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const capturePhoto = async () => {
    const video = videoRef.current;
    if (!video) return;
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      setCamera((prev) => ({ ...prev, error: tt("ph_captureFail") }));
      return;
    }
    context.drawImage(video, 0, 0, width, height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) {
      setCamera((prev) => ({ ...prev, error: tt("ph_captureFail") }));
      return;
    }

    const file = new File([blob], `employee-${employeeNumber}.jpg`, { type: "image/jpeg" });
    stopCamera();
    await submitPhoto(file);
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    await submitPhoto(file);
  };

  return (
    <div className="emp-photo-panel">
      {objectUrl ? (
        <img className="emp-photo" src={objectUrl} alt={t("ph_alt")} />
      ) : (
        <span className="emp-photo emp-photo__placeholder" aria-label={t("ph_none")}>
          {t("ph_none")}
        </span>
      )}

      <div className="emp-photo-panel__controls">
        <label className="admin-field" htmlFor="emp-photo-input">
          <span className="admin-field__label">
            {objectUrl ? t("ph_replace") : t("ph_upload")}
          </span>
          <input
            id="emp-photo-input"
            ref={fileInputRef}
            type="file"
            accept={ACCEPT}
            onChange={handleFileChange}
            disabled={uploading}
          />
        </label>
        {uploading ? <p className="emp-note">{t("ph_uploading")}</p> : null}
        {error ? <InlineError message={error} /> : null}

        {/* Camera capture — browser-only (getUserMedia + canvas). No dependency,
            and it degrades to file upload when the API or device is unavailable. */}
        <div className="emp-photo-camera">
          {!camera.open ? (
            <button
              type="button"
              className="admin-lib-btn admin-lib-btn--ghost"
              onClick={startCamera}
              disabled={uploading}
            >
              {t("ph_take")}
            </button>
          ) : (
            <>
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <video
                ref={videoRef}
                className="emp-photo-camera__video"
                autoPlay
                playsInline
                muted
                aria-label={t("ph_preview")}
              />
              <div className="emp-form__actions">
                <button
                  type="button"
                  className="admin-lib-btn"
                  onClick={capturePhoto}
                  disabled={uploading || camera.starting}
                >
                  {camera.starting ? t("ph_starting") : t("ph_capture")}
                </button>
                <button
                  type="button"
                  className="admin-lib-btn admin-lib-btn--ghost"
                  onClick={stopCamera}
                  disabled={uploading}
                >
                  {t("cancel")}
                </button>
              </div>
            </>
          )}
          {camera.error ? <InlineError message={camera.error} /> : null}
        </div>
      </div>
    </div>
  );
}
