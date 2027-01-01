import React, { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { getVerificationFields } from "./riderSafetyCategories";
import "./RideVerificationPrompt.css";
import { tr } from "../i18nText";

export default function RideVerificationPrompt({ ride, open, onConfirm, onDismiss }) {
  const { t } = useTranslation();
  const [checked, setChecked] = useState(false);
  if (!open || !ride) return null;

  const fields = getVerificationFields(ride);

  return createPortal(
    <div className="ride-verification" role="dialog" aria-labelledby="ride-verification-title">
      <div className="ride-verification__card">
        <span className="ride-verification__eyebrow">{t("safetyPanel.eyebrow")}</span>
        <h2 id="ride-verification-title">{tr("ui.verify_your_ride_before_entering", "Verify your ride before entering")}</h2>
        <p>{tr("ui.confirm_the_driver_and_vehicle_match_what_yala_shows_before_", "Confirm the driver and vehicle match what Yala shows before you get in.")}</p>

        <div className="ride-verification__grid">
          {fields.driverPhoto ? (
            <img src={fields.driverPhoto} alt="" className="ride-verification__photo" />
          ) : (
            <div className="ride-verification__photo ride-verification__photo--placeholder">
              {fields.driverName.slice(0, 1)}
            </div>
          )}
          <dl>
            <div><dt>{tr("ui.driver", "Driver")}</dt><dd>{fields.driverName}</dd></div>
            <div><dt>{tr("ui.vehicle", "Vehicle")}</dt><dd>{fields.vehicle}</dd></div>
            <div><dt>{tr("ui.color", "Color")}</dt><dd>{fields.color}</dd></div>
            <div><dt>{tr("ui.plate", "Plate")}</dt><dd>{fields.plate}</dd></div>
            {fields.verified ? <div><dt>{tr("ui.status", "Status")}</dt><dd>{tr("ui.verified_driver", "Verified driver")}</dd></div> : null}
          </dl>
        </div>

        <label className="ride-verification__check">
          <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
          <span>{tr("ui.i_verified_the_driver_photo_name_vehicle_and_plate_number", "I verified the driver photo, name, vehicle, and plate number.")}</span>
        </label>

        <div className="ride-verification__actions">
          <button type="button" className="ride-verification__secondary" onClick={onDismiss}>
            Not yet
          </button>
          <button
            type="button"
            className="ride-verification__primary"
            disabled={!checked}
            onClick={() => {
              onConfirm?.();
              setChecked(false);
            }}
          >
            Looks correct
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
