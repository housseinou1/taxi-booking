/**
 * Regression coverage for the "Ride cancelled" banner flashing on YALA Rider.
 *
 * The banner used to be written by every cancellation source (cancel API
 * response, WebSocket frame, 3s poll, resume refresh), each arming its own
 * dismissal timer. A late duplicate re-armed the message after one timer had
 * cleared it, which the rider saw as repeated flashing.
 *
 * These tests drive duplicate cancellation events through the real RiderHome
 * wiring and assert the banner is shown once, keeps a single dismissal window,
 * and never comes back after it has been dismissed.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import RiderHome from './RiderHome';
import { RideProvider } from '../context/RideContext';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, fallback) => fallback || key,
    i18n: { language: 'en', changeLanguage: jest.fn() },
  }),
}));

jest.mock('./MapView', () =>
  function MockMapView({ center }) {
    return <div data-testid="map-container" data-center={JSON.stringify(center)} />;
  }
);

jest.mock('./BottomSheet', () =>
  function MockBottomSheet({ children }) {
    return <div data-testid="bottom-sheet">{children}</div>;
  }
);

jest.mock('./ServiceHub', () => () => null);
jest.mock('./LocationInput', () => () => null);
jest.mock('./RideTypeSelector', () => () => null);
jest.mock('./BookingConfirmation', () => () => null);
jest.mock('./PostRidePayRate', () => () => null);
jest.mock('./RiderHamburgerMenu', () => () => null);
jest.mock('../../components/RideChat', () => () => null);
jest.mock('../../safety/SafetyEmergencyPanel', () => () => null);
jest.mock('../../safety/TripSafetyPrompt', () => () => null);
jest.mock('../../components/RouteTimeline', () => ({
  __esModule: true,
  default: () => null,
  buildBookingRoutePoints: () => [],
}));

jest.mock('./RideTracker', () => ({
  __esModule: true,
  default: function MockRideTracker({ ride, onCancelSuccess }) {
    return (
      <div data-testid="ride-tracker">
        <span>{`Tracking ride ${ride.id}`}</span>
        <button type="button" onClick={() => onCancelSuccess({ status: 'cancelled' })}>
          Cancel ride
        </button>
      </div>
    );
  },
}));

jest.mock('../../safety/useTripSafetyMonitor', () => ({
  __esModule: true,
  default: () => ({ openEvent: null, respond: jest.fn() }),
}));

jest.mock('../../legal/legalApi', () => ({
  fetchLegalStatus: jest.fn().mockResolvedValue({ ride: { compliance_current: true } }),
  acceptRideLegal: jest.fn().mockResolvedValue({}),
}));

jest.mock('../../legal/legalVersionGate', () => ({
  redirectIfLegalResignRequired: () => false,
}));

const mockTermsSetters = {
  setTermsChecked: jest.fn(),
  setPrivacyChecked: jest.fn(),
};

jest.mock('../../legal/components/RiderTermsAcceptance', () => ({
  useRiderLegalAcceptance: () => ({
    termsChecked: true,
    privacyChecked: true,
    allAccepted: true,
    ...mockTermsSetters,
  }),
}));

jest.mock('../../auth/authenticatedApi', () => ({
  resetAuthRedirectFlag: jest.fn(),
}));

jest.mock('../../driver/components/MultiStopProgress', () => ({
  getNextPendingStop: () => null,
}));

jest.mock('../../marketConfig', () => ({
  MARKET: {
    defaultCity: 'Nouakchott',
    defaultPickup: { label: 'Sebkha', position: [18.0735, -15.9582] },
    defaultDestination: { label: 'Toujounine', position: [18.0896, -15.9754] },
    center: [18.0735, -15.9582],
    currency: 'MRU',
    locations: [],
    fare: {
      regular: { label: 'Regular', base: 175, perKm: 20 },
      xl: { label: 'XL', base: 225, perKm: 25 },
      comfort: { label: 'Comfort', base: 275, perKm: 30 },
      share: { label: 'Share', base: 150, perKm: 15 },
    },
  },
  getLocationsByCity: () => [],
  calculateDistanceKm: () => 5,
  isPointInServiceArea: () => true,
  formatMoney: (amount) => `${Number(amount || 0).toFixed(2)} MRU`,
}));

// Subscribers are collected inside the mock factory (available through
// globalThis) so the test never depends on hoisting order for mock variables.
jest.mock('../services/wsService', () => {
  const subscribers = [];
  // eslint-disable-next-line no-undef
  globalThis.__riderWsSubscribers = subscribers;

  const subscribeRideUpdates = (callback) => {
    subscribers.push(callback);
    return () => {
      const index = subscribers.indexOf(callback);
      if (index >= 0) subscribers.splice(index, 1);
    };
  };

  return {
    __esModule: true,
    default: {
      subscribeRideUpdates,
      subscribeDriverPosition: () => () => {},
      joinRideGroup: () => {},
      leaveRideGroup: () => {},
    },
    subscribeRideUpdates,
    subscribeDriverPosition: () => () => {},
    joinRideGroup: () => {},
    leaveRideGroup: () => {},
    resetWsConnection: () => {},
  };
});

function getRideSubscribers() {
  return globalThis.__riderWsSubscribers || [];
}

jest.mock('../services/routeService', () => ({
  __esModule: true,
  default: { getRoute: jest.fn().mockResolvedValue(null) },
}));

const mockGetRiderProfile = jest.fn();
const mockGetActiveRide = jest.fn();
const mockGetRideById = jest.fn();
const mockCancelRide = jest.fn();

jest.mock('../services/apiService', () => ({
  __esModule: true,
  default: {
    requestRide: jest.fn(),
    getRiderProfile: (...args) => mockGetRiderProfile(...args),
    getActiveRide: (...args) => mockGetActiveRide(...args),
    getRideById: (...args) => mockGetRideById(...args),
    cancelRide: (...args) => mockCancelRide(...args),
    validatePromo: jest.fn(),
    estimateFare: jest.fn(),
    addRideStop: jest.fn(),
  },
}));

const ACCEPTED_RIDE = {
  id: 101,
  status: 'accepted',
  driver_name: 'Moussa Ba',
  pickup: { label: 'Ksar', position: [18.1002, -15.9631] },
  destination: { label: 'Arafat', position: [18.0466, -15.9657] },
  pickup_lat: 18.1002,
  pickup_lng: -15.9631,
  destination_lat: 18.0466,
  destination_lng: -15.9657,
  stops: [],
  fare: 300,
};

function renderRiderHome() {
  return render(
    <RideProvider>
      <RiderHome />
    </RideProvider>
  );
}

async function emitRideUpdate(payload) {
  const subscribers = getRideSubscribers();
  if (subscribers.length === 0) {
    throw new Error('RiderHome did not subscribe to ride updates');
  }
  await act(async () => {
    subscribers.forEach((callback) => callback(payload));
    await Promise.resolve();
  });
}

describe('YALA Rider — cancellation banner does not flash', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    getRideSubscribers().length = 0;

    mockGetRiderProfile.mockResolvedValue({ first_name: 'Test', phone_number: '+22245001234' });
    mockGetActiveRide.mockResolvedValue(ACCEPTED_RIDE);
    mockGetRideById.mockResolvedValue(ACCEPTED_RIDE);
    mockCancelRide.mockResolvedValue({ status: 'cancelled' });
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('shows one banner for duplicated WebSocket cancellation frames and dismisses once', async () => {
    renderRiderHome();

    await waitFor(() => {
      expect(screen.getByText('Tracking ride 101')).toBeInTheDocument();
    });

    // Backend/duplicate deliveries of the same cancellation.
    await emitRideUpdate({ ride_id: 101, status: 'cancelled' });
    await emitRideUpdate({ ride_id: 101, status: 'cancelled' });
    await emitRideUpdate({ type: 'ride_cancelled', ride_id: 101 });
    await emitRideUpdate({ ride_id: '101', status: 'cancelled' });

    // Exactly one banner node — duplicates cannot stack.
    expect(screen.getAllByText('Ride cancelled')).toHaveLength(1);

    // The rider is back on the normal home sheet and can book again.
    expect(screen.queryByTestId('ride-tracker')).not.toBeInTheDocument();
    expect(screen.getAllByText('Where to?').length).toBeGreaterThan(0);

    // A duplicate that lands mid-dismissal must not restart the timer.
    act(() => {
      jest.advanceTimersByTime(4000);
    });
    await emitRideUpdate({ ride_id: 101, status: 'cancelled' });
    expect(screen.getAllByText('Ride cancelled')).toHaveLength(1);

    // Original 5s window closes on schedule (not 5s after the duplicate).
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.queryByText('Ride cancelled')).not.toBeInTheDocument();

    // A very late duplicate must not bring the banner back.
    await emitRideUpdate({ ride_id: 101, status: 'cancelled' });
    expect(screen.queryByText('Ride cancelled')).not.toBeInTheDocument();
  });

  it('treats the cancel API response and the WebSocket frame as one cancellation', async () => {
    renderRiderHome();

    await waitFor(() => {
      expect(screen.getByText('Tracking ride 101')).toBeInTheDocument();
    });

    // Rider taps Cancel → RideTracker calls onCancelSuccess (API response).
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel ride' }));
      await Promise.resolve();
    });

    // The same cancellation also arrives over the WebSocket.
    await emitRideUpdate({ ride_id: 101, status: 'cancelled' });
    await emitRideUpdate({ ride_id: 101, status: 'cancelled' });

    expect(screen.getAllByText('Ride cancelled')).toHaveLength(1);

    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(screen.queryByText('Ride cancelled')).not.toBeInTheDocument();
  });

  it('ignores a stale cancellation for a previous ride once the ride is gone', async () => {
    renderRiderHome();

    await waitFor(() => {
      expect(screen.getByText('Tracking ride 101')).toBeInTheDocument();
    });

    await emitRideUpdate({ ride_id: 101, status: 'cancelled' });
    await emitRideUpdate({ ride_id: 101, status: 'cancelled' });

    // A late frame for an unrelated/previous ride must not re-arm the banner.
    await emitRideUpdate({ ride_id: 55, status: 'cancelled' });

    expect(screen.getAllByText('Ride cancelled')).toHaveLength(1);

    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(screen.queryByText('Ride cancelled')).not.toBeInTheDocument();
  });
});
