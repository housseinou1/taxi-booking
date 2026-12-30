import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { API_URL } from "../../apiConfig";
import { apiRequest } from "../DeliveryShared";

/**
 * Courier phone OTP — uses existing /auth/phone/* endpoints.
 * Does not mark a number verified without a successful OTP check.
 * While the server-side waiver is active (phone_verification_required=false)
 * the screen shows verification as optional — it never marks the step done.
 */
export default function DeliveryCourierPhoneVerification() {
  const { t } = useTranslation();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [verified, setVerified] = useState(false);
  const [verificationRequired, setVerificationRequired] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [codeSent, setCodeSent] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const me = await apiRequest(`${API_URL}/auth/me/`);
      setPhoneNumber(me.phone_number || "");
      setVerified(Boolean(me.phone_verified || me.is_phone_verified));
      setVerificationRequired(me.phone_verification_required !== false);
    } catch (err) {
      setError(err.message || t("delivery.phoneVerification.loadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const requestCode = async () => {
    setBusy("request");
    setError("");
    setMessage("");
    try {
      const data = await apiRequest(`${API_URL}/auth/phone/request-code/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose: "phone_ownership" }),
      });
      setCodeSent(true);
      if (data.sms_failed) {
        setError(t("delivery.phoneVerification.smsFailed"));
      } else if (data.message && String(data.message).toLowerCase().includes("already verified")) {
        setVerified(true);
        setMessage(data.message);
        await loadStatus();
      } else {
        setMessage(data.message || t("delivery.phoneVerification.codeSent"));
      }
      if (data.debug_code) {
        setMessage((prev) => `${prev} (debug code: ${data.debug_code})`);
      }
    } catch (err) {
      setError(err.message || t("delivery.phoneVerification.sendError"));
    } finally {
      setBusy("");
    }
  };

  const verifyCode = async () => {
    const trimmed = String(code || "").trim();
    if (trimmed.length !== 6) {
      setError(t("delivery.phoneVerification.enterCode"));
      return;
    }
    setBusy("verify");
    setError("");
    setMessage("");
    try {
      const data = await apiRequest(`${API_URL}/auth/phone/verify/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmed }),
      });
      if (data.phone_verified) {
        setVerified(true);
        setCode("");
        setMessage(data.message || t("delivery.phoneVerification.verified"));
        try {
          const user = JSON.parse(localStorage.getItem("user") || "{}");
          localStorage.setItem(
            "user",
            JSON.stringify({ ...user, phone_verified: true, phone_verified_at: new Date().toISOString() })
          );
        } catch (_err) {
          // ignore local cache write failures
        }
        await loadStatus();
      } else {
        // The code verified the registered EMAIL (SMS fallback) — that does
        // not prove phone ownership, so the step must stay pending.
        setCode("");
        setError(t("delivery.phoneVerification.emailCodeNote"));
      }
    } catch (err) {
      setError(err.message || t("delivery.phoneVerification.verifyFailed"));
    } finally {
      setBusy("");
    }
  };

  if (loading) {
    return (
      <div className="delivery-uber-card">
        <p>{t("delivery.phoneVerification.loading")}</p>
      </div>
    );
  }

  return (
    <div className="delivery-uber-card" data-testid="courier-phone-verification">
      <h2>{t("delivery.phoneVerification.title")}</h2>
      <p>{t("delivery.phoneVerification.description")}</p>
      {!verificationRequired && !verified ? (
        <p className="delivery-uber-trip__notes" data-testid="courier-phone-optional-note">
          {t("delivery.phoneVerification.optionalNote")}
        </p>
      ) : null}
      <p>
        <strong>{t("delivery.phoneVerification.phoneLabel")}:</strong>{" "}
        {phoneNumber || t("delivery.phoneVerification.phoneNotSet")}
      </p>
      {verified ? (
        <p data-testid="courier-phone-verified">{t("delivery.phoneVerification.verified")}</p>
      ) : (
        <div className="delivery-uber-offer__actions" style={{ flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            className="delivery-uber__btn delivery-uber__btn--secondary"
            disabled={!phoneNumber || busy === "request"}
            onClick={requestCode}
          >
            {busy === "request"
              ? t("delivery.phoneVerification.sending")
              : codeSent
                ? t("delivery.phoneVerification.resend")
                : t("delivery.phoneVerification.sendSms")}
          </button>
          <input
            aria-label={t("delivery.phoneVerification.enterCode")}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder={t("delivery.phoneVerification.codePlaceholder")}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            disabled={!phoneNumber}
          />
          <button
            type="button"
            className="delivery-uber__btn"
            disabled={!phoneNumber || busy === "verify" || code.length !== 6}
            onClick={verifyCode}
          >
            {busy === "verify" ? t("delivery.phoneVerification.verifying") : t("delivery.phoneVerification.verify")}
          </button>
        </div>
      )}
      {message ? <p className="delivery-uber-trip__notes">{message}</p> : null}
      {error ? (
        <p className="delivery-uber-trip__notes" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
