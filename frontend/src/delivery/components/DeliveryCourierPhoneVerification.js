import React, { useCallback, useEffect, useState } from "react";

import { API_URL } from "../../apiConfig";
import { apiRequest } from "../DeliveryShared";

/**
 * Courier phone OTP — uses existing /auth/phone/* endpoints.
 * Does not mark a number verified without a successful OTP check.
 */
export default function DeliveryCourierPhoneVerification() {
  const [phoneNumber, setPhoneNumber] = useState("");
  const [verified, setVerified] = useState(false);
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
    } catch (err) {
      setError(err.message || "Could not load phone status.");
    } finally {
      setLoading(false);
    }
  }, []);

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
        setError(
          "A verification code was prepared, but SMS delivery failed. Try again later or contact Yala support."
        );
      } else if (data.message && String(data.message).toLowerCase().includes("already verified")) {
        setVerified(true);
        setMessage(data.message);
        await loadStatus();
      } else {
        setMessage(data.message || "Verification code sent. Check your phone.");
      }
      if (data.debug_code) {
        setMessage((prev) => `${prev} (debug code: ${data.debug_code})`);
      }
    } catch (err) {
      setError(err.message || "Could not send verification code.");
    } finally {
      setBusy("");
    }
  };

  const verifyCode = async () => {
    const trimmed = String(code || "").trim();
    if (trimmed.length !== 6) {
      setError("Enter the six-digit verification code.");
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
        setMessage(data.message || "Phone number verified.");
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
        setError(
          "That code verified your email address, but phone verification still requires an SMS code sent to your phone. If SMS is not arriving, contact Yala support."
        );
      }
    } catch (err) {
      setError(err.message || "Phone verification failed.");
    } finally {
      setBusy("");
    }
  };

  if (loading) {
    return (
      <div className="delivery-uber-card">
        <p>Loading phone verification…</p>
      </div>
    );
  }

  return (
    <div className="delivery-uber-card" data-testid="courier-phone-verification">
      <h2>Verify phone number</h2>
      <p>
        Confirm your phone so customers and support can reach you. This step stays pending until
        you enter a valid SMS code.
      </p>
      <p>
        <strong>Phone:</strong> {phoneNumber || "Not set — add a phone in Courier profile first."}
      </p>
      {verified ? (
        <p data-testid="courier-phone-verified">Phone verified.</p>
      ) : (
        <div className="delivery-uber-offer__actions" style={{ flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            className="delivery-uber__btn delivery-uber__btn--secondary"
            disabled={!phoneNumber || busy === "request"}
            onClick={requestCode}
          >
            {busy === "request" ? "Sending…" : codeSent ? "Resend code" : "Send SMS code"}
          </button>
          <input
            aria-label="Six-digit verification code"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="6-digit code"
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
            {busy === "verify" ? "Verifying…" : "Verify"}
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
