import React, { useCallback, useEffect, useState } from "react";

import { API_URL } from "../apiConfig";
import authenticatedApi from "../auth/authenticatedApi";
import { getDriverColors, isDriverYalaUI } from "./yalaColors";
import { tr } from "../i18nText";

function formatGeneratedAt(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return String(value);
  }
}

export default function DriverCodePage() {
  const COLORS = getDriverColors();
  const yalaUI = isDriverYalaUI();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [qr, setQr] = useState(null);

  const loadQr = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await authenticatedApi.get(`${API_URL}/drivers/me/qr-code/`);
      setQr(response.data || null);
    } catch (err) {
      const detail =
        err.response?.data?.detail ||
        err.response?.data?.error ||
        err.message ||
        tr("ui.could_not_load_your_driver_qr_code", "Could not load your driver QR code.");
      setError(detail);
      setQr(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQr();
  }, [loadQr]);

  const pageStyle = {
    minHeight: "100%",
    background: yalaUI ? "#f3f4f6" : COLORS.darkNavy,
    color: COLORS.white,
    padding: "20px 16px 40px",
    boxSizing: "border-box",
  };

  const cardStyle = {
    background: COLORS.cardBg,
    border: `1px solid ${COLORS.cardBorder}`,
    borderRadius: 20,
    padding: "24px 20px",
    textAlign: "center",
  };

  return (
    <div style={pageStyle}>
      <p style={{ margin: "0 0 6px", color: COLORS.lightGray, fontSize: 13, fontWeight: 600 }}>{tr("ui.rider_verification", "Rider verification")}</p>
      <h1 style={{ margin: "0 0 18px", fontSize: 26, fontWeight: 800, color: COLORS.white }}>{tr("driverMenu.code", "Driver Code")}</h1>
      <p style={{ margin: "0 0 20px", color: COLORS.lightGray, fontSize: 14, lineHeight: 1.45 }}>{tr("ui.show_this_qr_code_so_riders_can_verify_you_are_an_approved_y", "Show this QR code so riders can verify you are an approved Yala driver.")}</p>

      <div style={cardStyle}>
        {loading ? (
          <p style={{ color: COLORS.lightGray, margin: 0 }}>{tr("ui.loading_qr_code", "Loading QR code...")}</p>
        ) : error ? (
          <>
            <p style={{ color: COLORS.errorRed, margin: "0 0 16px" }}>{error}</p>
            <button
              type="button"
              onClick={loadQr}
              style={{
                background: COLORS.primaryGreen,
                color: "#fff",
                border: "none",
                borderRadius: 999,
                padding: "12px 22px",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >{tr("ui.try_again", "Try again")}</button>
          </>
        ) : (
          <>
            <div
              style={{
                background: "#fff",
                borderRadius: 16,
                padding: 16,
                display: "inline-block",
                marginBottom: 18,
              }}
            >
              {qr?.qr_code_image ? (
                <img
                  src={qr.qr_code_image}
                  alt={tr("ui.driver_verification_qr_code", "Driver verification QR code")}
                  width={220}
                  height={220}
                  style={{ display: "block", width: 220, height: 220 }}
                />
              ) : (
                <div
                  style={{
                    width: 220,
                    height: 220,
                    display: "grid",
                    placeItems: "center",
                    color: "#6b7280",
                    fontSize: 13,
                  }}
                >{tr("ui.qr_image_unavailable", "QR image unavailable")}</div>
              )}
            </div>

            <p style={{ margin: "0 0 6px", color: COLORS.lightGray, fontSize: 13 }}>{tr("ui.your_driver_code", "Your driver code")}</p>
            <p
              style={{
                margin: "0 0 14px",
                fontSize: 34,
                fontWeight: 900,
                letterSpacing: 4,
                color: COLORS.primaryGreen,
              }}
            >
              {qr?.driver_code || "------"}
            </p>
            {qr?.generated_at ? (
              <p style={{ margin: 0, color: COLORS.textMuted, fontSize: 12 }}>
                Generated {formatGeneratedAt(qr.generated_at)}
              </p>
            ) : null}
          </>
        )}
      </div>

      <p style={{ margin: "18px 0 0", color: COLORS.textMuted, fontSize: 12, lineHeight: 1.4 }}>{tr("ui.riders_scan_this_code_in_the_yala_app_do_not_share_screensho", "Riders scan this code in the Yala app. Do not share screenshots publicly.")}</p>
    </div>
  );
}
