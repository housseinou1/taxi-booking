import React, { useCallback, useRef } from 'react';
import PromoCodeInput from './PromoCodeInput';
import RideTypeSelector from './RideTypeSelector';
import RouteTimeline, { buildBookingRoutePoints } from '../../components/RouteTimeline';
import RiderTermsAcceptance from '../../legal/components/RiderTermsAcceptance';
import { filterRiderPaymentOptions } from '../../config/backendFeatureGates';
import './BookingConfirmation.css';
import { tr } from "../../i18nText";
/**
 * Ride type display labels.
 */
const RIDE_TYPE_LABELS = {
  regular: 'Regular',
  comfort: 'Comfort',
  xl: 'XL',
  share: 'Share',
};

const BASE_PAYMENT_OPTIONS = [
  { id: 'cash', label: 'Cash' },
  { id: 'bankily', label: 'Bankily' },
  { id: 'masrvi', label: 'Masrvi' },
  { id: 'seddad', label: 'Sedad' },
  { id: 'bim_bank', label: 'BimBank' },
  { id: 'bci_pay', label: 'BCI Pay' },
  { id: 'amanty', label: 'Amanty' },
  { id: 'card', label: 'Card' },
];

const PAYMENT_OPTIONS = filterRiderPaymentOptions(BASE_PAYMENT_OPTIONS);

function formatDistance(distanceKm) {
  const distance = Number(distanceKm);
  return Number.isFinite(distance) && distance > 0 ? `${distance.toFixed(1)} km` : 'Calculating';
}

function formatMinutes(minutes, fallback = 'Calculating') {
  const value = Number(minutes);
  return Number.isFinite(value) && value > 0 ? `${Math.round(value)} min` : fallback;
}

/**
 * BookingConfirmation component — displays booking summary and handles ride submission.
 *
 * Props:
 * - pickup: { label, position } — pickup location
 * - destination: { label, position } — destination location
 * - stops: Location[] — intermediate stops (0-3)
 * - rideType: 'regular' | 'comfort' | 'xl' | 'share'
 * - fare: number — estimated fare in MRU
 * - discountedFare: optional discounted fare
 * - promoCode: optional applied promo code string
 * - onConfirm: () => void — called after successful ride request
 * - onPromoApply: (code: string) => void — called when promo code is submitted
 * - loading: boolean — whether ride request is in progress
 * - error: optional error string from ride request failure
 * - profile: optional rider profile object (display only)
 * - routeInfo: optional route info { distanceKm, etaMinutes }
 * - promoError: optional error from promo validation
 * - promoLoading: optional loading state for promo validation
 * - paymentMethod: selected payment method id
 * - onPaymentMethodChange: (methodId) => void
 * - legalCompliant: whether rider already accepted current terms
 * - termsChecked / privacyChecked / onTermsChange / onPrivacyChange
 */
function BookingConfirmation({
  pickup,
  destination,
  stops = [],
  rideType,
  fare,
  discountedFare,
  promoCode,
  onConfirm,
  onPromoApply,
  onRideTypeChange,
  loading,
  error,
  profile,
  routeInfo,
  promoError,
  promoLoading,
  paymentMethod = 'cash',
  onPaymentMethodChange,
  legalCompliant = false,
  termsChecked = false,
  privacyChecked = false,
  onTermsChange,
  onPrivacyChange,
}) {
  const submittingRef = useRef(false);

  const hasDiscount = discountedFare != null && discountedFare < fare;
  const displayFare = hasDiscount ? discountedFare : fare;
  const routePoints = buildBookingRoutePoints({ pickup, stops, destination });
  const legalReady = legalCompliant || (termsChecked && privacyChecked);
  const selectedPayment = PAYMENT_OPTIONS.find((option) => option.id === paymentMethod);
  const estimateItems = [
    ['Estimated arrival', formatMinutes(routeInfo?.etaMinutes)],
    ['Distance', formatDistance(routeInfo?.distanceKm)],
    ['Duration', formatMinutes(routeInfo?.durationMinutes ?? routeInfo?.etaMinutes)],
    ['Vehicle category', RIDE_TYPE_LABELS[rideType] || rideType],
    ['Payment method', selectedPayment?.label || 'Cash'],
  ];

  const handleConfirm = useCallback(async () => {
    // Prevent duplicate submissions
    if (loading || submittingRef.current || !legalReady) {
      return;
    }

    submittingRef.current = true;

    try {
      if (onConfirm) {
        await onConfirm();
      }
    } finally {
      submittingRef.current = false;
    }
  }, [loading, onConfirm, legalReady]);

  return (
    <div className="booking-confirmation" role="region" aria-label={tr("ui.booking_confirmation", "Booking confirmation")}>
      {/* Booking Summary */}
      <div className="booking-confirmation__summary">
        <h2 className="booking-confirmation__title">{tr("ui.confirm_your_ride", "Confirm Your Ride")}</h2>

        <div className="booking-confirmation__route-card">
          <RouteTimeline points={routePoints} compact />
        </div>

        {/* Ride Type */}
        <div className="booking-confirmation__ride-types">
          <span className="booking-confirmation__detail-label">{tr("ui.choose_ride_type", "Choose ride type")}</span>
          <RideTypeSelector
            distance={routeInfo?.distanceKm || 1}
            etaMinutes={routeInfo?.etaMinutes}
            selectedType={rideType}
            onSelect={onRideTypeChange}
          />
        </div>

        <div className="booking-confirmation__row">
          <span className="booking-confirmation__icon" aria-hidden="true">🚗</span>
          <div className="booking-confirmation__detail">
            <span className="booking-confirmation__detail-label">{tr("ui.ride_type", "Ride Type")}</span>
            <span className="booking-confirmation__detail-value">
              {RIDE_TYPE_LABELS[rideType] || rideType}
            </span>
          </div>
        </div>
        {/* Fare */}
        <div className="booking-confirmation__fare-section">
          <span className="booking-confirmation__fare-label">{tr("ui.estimated_fare", "Estimated Fare")}</span>
          <div className="booking-confirmation__fare-value">
            {hasDiscount && (
              <span className="booking-confirmation__fare-original">
                {Math.round(fare)} MRU
              </span>
            )}
            <span className="booking-confirmation__fare-amount">
              {Math.round(displayFare)} MRU
            </span>
          </div>
        </div>

        <dl className="booking-confirmation__estimate-grid" aria-label={tr("ui.fare_estimate_details", "Fare estimate details")}>
          {estimateItems.map(([label, value]) => (
            <div className="booking-confirmation__estimate-item" key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="booking-confirmation__payment-section" role="group" aria-label={tr("payments.methods.label", "Payment method")}>
        <span className="booking-confirmation__detail-label">{tr("payments.methods.label", "Payment method")}</span>
        <div className="booking-confirmation__payment-options">
          {PAYMENT_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`booking-confirmation__payment-option${
                paymentMethod === option.id ? ' booking-confirmation__payment-option--active' : ''
              }`}
              aria-pressed={paymentMethod === option.id}
              onClick={() => onPaymentMethodChange?.(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {/* Promo Code Section */}
      <PromoCodeInput
        onApply={onPromoApply}
        currentCode={promoCode}
        error={promoError}
        loading={promoLoading}
      />

      <RiderTermsAcceptance
        termsChecked={termsChecked}
        privacyChecked={privacyChecked}
        onTermsChange={onTermsChange}
        onPrivacyChange={onPrivacyChange}
        compliant={legalCompliant}
        hideIfCompliant
        returnPath="/rider-dashboard"
      />

      {/* Error Notification */}
      {error && (
        <div
          className="booking-confirmation__error"
          role="alert"
          aria-live="assertive"
        >
          {error}
        </div>
      )}

      {/* Confirm Button */}
      <button
        className="booking-confirmation__confirm-btn"
        onClick={handleConfirm}
        disabled={loading || !legalReady}
        aria-busy={loading}
        aria-label={loading ? 'Requesting ride...' : 'Confirm booking'}
      >
        {loading ? (
          <span className="booking-confirmation__spinner" aria-hidden="true" />
        ) : null}
        <span>{loading ? 'Requesting...' : 'Confirm Booking'}</span>
      </button>
    </div>
  );
}

export default BookingConfirmation;
