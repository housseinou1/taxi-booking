import React from "react";

/**
 * Icons for the large GO ONLINE button: a steering wheel for YALA Driver and a delivery
 * box-on-a-scooter for YALA Delivery. Plain SVG, `currentColor`, so they follow the button text.
 */
export function SteeringWheelIcon({ size = 26 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="2.4" fill="currentColor" />
      <path
        d="M2.9 10.6c2.6.5 5.1.3 7-.6M21.1 10.6c-2.6.5-5.1.3-7-.6M12 14.4V21"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function DeliveryBoxIcon({ size = 26 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M12 2.8 20 7v10l-8 4.2L4 17V7l8-4.2Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M4.3 7.2 12 11.4l7.7-4.2M12 11.4v9.6" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M8 4.9l7.6 4.1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function PowerIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M12 3v8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M6.4 6.9a8 8 0 1 0 11.2 0"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function LocateIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="6.2" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      <path d="M12 2v3.2M12 18.8V22M2 12h3.2M18.8 12H22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function CoinsIcon({ size = 26 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <ellipse cx="12" cy="6.5" rx="7" ry="3.2" fill="#FFC400" stroke="#B88700" strokeWidth="1.4" />
      <path d="M5 6.5v4.8c0 1.8 3.1 3.2 7 3.2s7-1.4 7-3.2V6.5" fill="#FFC400" stroke="#B88700" strokeWidth="1.4" />
      <path d="M5 11.3v4.8c0 1.8 3.1 3.2 7 3.2s7-1.4 7-3.2v-4.8" fill="#F2A900" stroke="#B88700" strokeWidth="1.4" />
    </svg>
  );
}
