import React, { useEffect, useMemo, useState } from "react";

import authenticatedApi from "../../auth/authenticatedApi";
import { API_URL } from "../../apiConfig";
import { SearchableSelect } from "../components/library";
import { buildWorkingCitySelectOptions } from "./majorOperatingCities";
import "./ChangeWorkingCityModal.css";
import { tr } from "../../i18nText";

const ADMIN_CHANGE_URL = `${API_URL}/operations/operating-city-admin-change/`;
/** Registry operating catalog (13 principal cities) — not the full locations dump. */
const CITIES_URL = `${API_URL}/cities/`;

/**
 * CEO-only modal: administrative working-city correction or authorized transfer.
 * Uses SearchableSelect — no free-text city entry.
 */
export default function ChangeWorkingCityModal({
  open,
  onClose,
  onSuccess,
  subject,
}) {
  const [cityCatalog, setCityCatalog] = useState([]);
  const [loadingCities, setLoadingCities] = useState(false);
  const [cityError, setCityError] = useState("");
  const [actionType, setActionType] = useState("correction");
  const [toCityId, setToCityId] = useState("");
  const [reason, setReason] = useState("");
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const accountId = subject?.accountId ?? subject?.userId ?? subject?.id ?? "—";
  const displayName = subject?.name || subject?.email || "Account";
  const registeredCity = subject?.registeredCity || "—";
  const authorizedCity = subject?.authorizedCity || "—";
  const kindLabel = subject?.kind === "driver" ? "Driver" : "Courier";

  useEffect(() => {
    if (!open) return undefined;
    setActionType("correction");
    setToCityId("");
    setReason("");
    setConfirmChecked(false);
    setConfirmText("");
    setError("");
    setCityError("");
    let cancelled = false;
    (async () => {
      setLoadingCities(true);
      try {
        const res = await authenticatedApi.get(CITIES_URL);
        if (!cancelled) setCityCatalog(res.data || []);
      } catch (err) {
        if (!cancelled) {
          setCityCatalog([]);
          setCityError(err?.response?.data?.detail || err?.message || tr("ui.failed_to_load_cities", "Failed to load cities."));
        }
      } finally {
        if (!cancelled) setLoadingCities(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, subject?.userId]);

  const cityOptions = useMemo(
    () =>
      buildWorkingCitySelectOptions(cityCatalog, {
        currentCityName: authorizedCity === "—" ? "" : authorizedCity,
        disableCurrent: true,
      }),
    [cityCatalog, authorizedCity]
  );

  if (!open) return null;

  const submit = async () => {
    setError("");
    if (!toCityId) {
      setError("Select a new working city from the list.");
      return;
    }
    if (String(reason || "").trim().length < 5) {
      setError("A written reason is required (5+ characters).");
      return;
    }
    if (!confirmChecked) {
      setError("Confirm the change before applying.");
      return;
    }
    if (String(confirmText || "").trim() !== "CONFIRM") {
      setError('Type CONFIRM in the production-change box before applying.');
      return;
    }
    if (!subject?.userId) {
      setError("Missing account user id.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await authenticatedApi.post(ADMIN_CHANGE_URL, {
        user_id: subject.userId,
        to_city_id: Number(toCityId),
        action_type: actionType,
        reason: String(reason).trim(),
        confirm: true,
      });
      onSuccess?.(res.data);
      onClose?.();
    } catch (err) {
      setError(
        err?.response?.data?.detail ||
          err?.response?.data?.error ||
          err?.message ||
          tr("ui.city_change_failed", "City change failed.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cwc-modal-overlay" role="presentation" onClick={onClose}>
      <div
        className="cwc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cwc-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="cwc-modal__header">
          <div>
            <p className="cwc-modal__eyebrow">CEO authorization required</p>
            <h2 id="cwc-modal-title">Change Working City</h2>
          </div>
          <button type="button" className="admin-lib-btn admin-lib-btn--ghost" onClick={onClose}>
            Close
          </button>
        </header>

        <div className="cwc-modal__body">
          <p className="cwc-modal__prod-warning" role="alert">
            PRODUCTION — this action writes to the live database immediately and is
            audited. Verify the account and destination city before continuing.
          </p>
          <dl className="cwc-modal__meta">
            <div>
              <dt>{kindLabel} name</dt>
              <dd>{displayName}</dd>
            </div>
            <div>
              <dt>Account ID</dt>
              <dd>{accountId}</dd>
            </div>
            <div>
              <dt>Registered city</dt>
              <dd>{registeredCity}</dd>
            </div>
            <div>
              <dt>Current authorized working city</dt>
              <dd>{authorizedCity}</dd>
            </div>
          </dl>

          <fieldset className="cwc-modal__fieldset">
            <legend>Action type</legend>
            <label className="cwc-modal__radio">
              <input
                type="radio"
                name="cwc-action-type"
                value="correction"
                checked={actionType === "correction"}
                onChange={() => {
                  setActionType("correction");
                  setToCityId("");
                }}
              />
              <span>
                <strong>Administrative city correction</strong>
                <em>Repair an incorrect authorized-city record (registration/system default mismatch).</em>
              </span>
            </label>
            <label className="cwc-modal__radio">
              <input
                type="radio"
                name="cwc-action-type"
                value="transfer"
                checked={actionType === "transfer"}
                onChange={() => {
                  setActionType("transfer");
                  setToCityId("");
                }}
              />
              <span>
                <strong>Authorized working city transfer</strong>
                <em>Relocate the authorized working city using the CEO city-transfer system.</em>
              </span>
            </label>
          </fieldset>

          <SearchableSelect
            label="New Working City"
            required
            searchable
            loading={loadingCities}
            loadingLabel="Loading principal regional cities…"
            emptyLabel="No principal regional cities available"
            error={cityError}
            placeholder="Search Aioun, Nouakchott, Nouadhibou…"
            searchPlaceholder="Type to filter principal cities…"
            value={toCityId}
            onChange={setToCityId}
            options={cityOptions}
          />

          <label className="cwc-modal__reason">
            Reason for change (required)
            <textarea
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Explain why this change is authorized…"
            />
          </label>

          <label className="cwc-modal__confirm">
            <input
              type="checkbox"
              checked={confirmChecked}
              onChange={(event) => setConfirmChecked(event.target.checked)}
            />
            I confirm this CEO-authorized change and understand it will be audited.
          </label>

          <label className="cwc-modal__confirm-text">
            Type <code>CONFIRM</code> to authorize this production change
            <input
              type="text"
              value={confirmText}
              onChange={(event) => setConfirmText(event.target.value)}
              placeholder="CONFIRM"
              autoComplete="off"
            />
          </label>

          {error ? (
            <p className="cwc-modal__error" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <footer className="cwc-modal__footer">
          <button
            type="button"
            className="admin-lib-btn admin-lib-btn--ghost"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="admin-lib-btn"
            onClick={submit}
            disabled={submitting || loadingCities}
          >
            {submitting ? "Applying…" : "Confirm city change"}
          </button>
        </footer>
      </div>
    </div>
  );
}
