import React, { useEffect, useState } from "react";
import { tr } from "../i18nText";
import {
  fetchSavedPaymentMethods,
  setDefaultPaymentMethod,
} from "./utils/riderProfileSettingsApi";
import {
  getPaymentMethodLabel,
  readStoredPaymentMethod,
  storePaymentMethod,
} from "./utils/paymentMethods";

export default function RiderPaymentSettings() {
  const [methods, setMethods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [bookingDefault, setBookingDefault] = useState(() => readStoredPaymentMethod());

  useEffect(() => {
    fetchSavedPaymentMethods()
      .then((data) => setMethods(data))
      .catch((err) => setError(err.message || tr("ui.could_not_load_payment_methods", "Could not load payment methods.")))
      .finally(() => setLoading(false));
  }, []);

  const handleSetDefault = async (method) => {
    setNotice("");
    try {
      await setDefaultPaymentMethod(method);
      storePaymentMethod(method.payment_type);
      setBookingDefault(method.payment_type);
      const refreshed = await fetchSavedPaymentMethods();
      setMethods(refreshed);
      setNotice(`${getPaymentMethodLabel(method.payment_type)} is now your default.`);
    } catch (err) {
      setError(err.response?.data?.error || err.message || tr("ui.could_not_update_default_method", "Could not update default method."));
    }
  };

  if (loading) return <p role="status">{tr("ui.loading_payment_settings", "Loading payment settings...")}</p>;

  return (
    <section className="rider-payment-settings" aria-label={tr("ui.payment_settings", "Payment settings")}>
      <div className="rider-payment-settings__header">
        <h2>{tr("ui.payment_settings", "Payment settings")}</h2>
        <p>{tr("ui.default_for_new_rides", "Default for new rides:")}<strong>{getPaymentMethodLabel(bookingDefault)}</strong></p>
      </div>

      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}

      {methods.length === 0 ? (
        <p>{tr("riderMenu.noMethods", "No saved payment methods yet.")}<button type="button" onClick={() => { window.location.href = "/payment-setup"; }}>{tr("ui.add_one", "Add one")}</button></p>
      ) : (
        <ul className="rider-payment-settings__list">
          {methods.map((method) => (
            <li key={method.id}>
              <div>
                <strong>{method.display_name || getPaymentMethodLabel(method.payment_type)}</strong>
                <span>{method.is_default ? "Default" : getPaymentMethodLabel(method.payment_type)}</span>
              </div>
              {!method.is_default ? (
                <button type="button" onClick={() => handleSetDefault(method)}>{tr("ui.set_default", "Set default")}</button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <div className="rider-payment-settings__links">
        <button type="button" onClick={() => { window.location.href = "/payment-setup"; }}>{tr("ui.manage_saved_methods", "Manage saved methods")}</button>
        <button type="button" onClick={() => { window.location.href = "/wallet"; }}>{tr("settings.openWallet", "Open wallet")}</button>
      </div>
    </section>
  );
}
