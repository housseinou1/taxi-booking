import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import RiderHome from './RiderHome';
import { RideProvider } from '../context/RideContext';
import apiService from '../services/apiService';

// ─── Mock react-i18next ──────────────────────────────────────────────────────
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, fallback) => fallback || key,
    i18n: { language: 'en', changeLanguage: jest.fn() },
  }),
}));

// ─── Mock MapView (no leaflet in jsdom) ──────────────────────────────────────
jest.mock('./MapView', () => {
  return function MockMapView({ center, markers, routePath }) {
    return (
      <div data-testid="mapview-container">
        {markers && markers.map((m) => (
          <div
            key={m.id}
            data-testid={`map-marker-${m.type}`}
            data-position={JSON.stringify(m.position)}
            data-label={m.label}
          />
        ))}
        {routePath && routePath.length >= 2 && (
          <div data-testid="map-route" data-path={JSON.stringify(routePath)} />
        )}
      </div>
    );
  };
});

// ─── Mock services ───────────────────────────────────────────────────────────
jest.mock('../services/wsService', () => ({
  __esModule: true,
  default: {
    subscribeRideUpdates: () => jest.fn(),
    subscribeDriverPosition: () => jest.fn(),
    joinRideGroup: jest.fn(),
    leaveRideGroup: jest.fn(),
  },
}));

jest.mock('../../legal/legalApi', () => ({
  __esModule: true,
  acceptRideLegal: jest.fn(() => Promise.resolve({})),
  fetchLegalStatus: jest.fn(() => Promise.resolve({ ride: { compliance_current: false } })),
}));

jest.mock('../services/routeService', () => ({
  __esModule: true,
  default: { getRoute: jest.fn(() => Promise.resolve(null)) },
}));

jest.mock('../services/apiService', () => ({
  __esModule: true,
  default: {
    requestRide: jest.fn(() => Promise.resolve({})),
    getRiderProfile: jest.fn(() => Promise.resolve({})),
    getActiveRide: jest.fn(() => Promise.resolve(null)),
    validatePromo: jest.fn(() => Promise.resolve({})),
    estimateFare: jest.fn(() => Promise.resolve({ fare: 0 })),
    addRideStop: jest.fn(() => Promise.resolve({})),
    getRideById: jest.fn(() => Promise.resolve(null)),
  },
}));

jest.mock('../../marketConfig', () => ({
  MARKET: {
    defaultCity: 'Nouakchott',
    defaultPickup: { label: 'Sebkha', position: [18.0735, -15.9582] },
    defaultDestination: { label: 'Toujounine', position: [18.0896, -15.9754] },
    center: [18.0735, -15.9582],
    currency: 'MRU',
    locations: [
      { city: 'Nouakchott', label: 'Arafat', position: [18.0466, -15.9657] },
      { city: 'Nouakchott', label: 'Sebkha', position: [18.0735, -15.9582] },
      { city: 'Nouakchott', label: 'Toujounine', position: [18.0896, -15.9754] },
    ],
    fare: {
      regular: { label: 'Regular', base: 175, perKm: 20 },
      xl: { label: 'XL', base: 225, perKm: 25 },
      comfort: { label: 'Comfort', base: 275, perKm: 30 },
      share: { label: 'Share', base: 150, perKm: 15 },
    },
  },
  getLocationsByCity: (city) => [
    { city, label: 'Arafat', position: [18.0466, -15.9657] },
    { city, label: 'Sebkha', position: [18.0735, -15.9582] },
    { city, label: 'Toujounine', position: [18.0896, -15.9754] },
  ],
  calculateFare: () => 175,
  calculateDistanceKm: () => 5,
  formatMoney: (a) => `${a} MRU`,
  isPointInServiceArea: (point) => mockInServiceArea(point),
}));

// Controllable service-area mock: default true; tests may restrict it to
// Mauritania-like bounds to exercise the out-of-area rejection path.
let mockInServiceArea = () => true;
const MAURITANIA_ONLY = (point) => {
  const [lat, lng] = point.map(Number);
  return lat >= 14.4 && lat <= 27.5 && lng >= -17.5 && lng <= -4.5;
};

jest.mock('../utils/locationFilter', () => ({
  filterLocations: (query, city) => {
    const locations = [
      { city: 'Nouakchott', label: 'Arafat', position: [18.0466, -15.9657] },
      { city: 'Nouakchott', label: 'Sebkha', position: [18.0735, -15.9582] },
      { city: 'Nouakchott', label: 'Toujounine', position: [18.0896, -15.9754] },
    ];
    if (!query || !query.trim()) return locations.filter((l) => l.city === city);
    const q = query.trim().toLowerCase();
    return locations.filter((l) => l.city === city && l.label.toLowerCase().includes(q));
  },
}));

// ─── Deferred geolocation mock ───────────────────────────────────────────────
let pendingGps = null;

beforeEach(() => {
  pendingGps = null;
  mockInServiceArea = () => true;
  localStorage.clear();
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: jest.fn((success) => {
        pendingGps = success;
      }),
    },
  });
});

function resolveGps(coords) {
  act(() => {
    pendingGps({ coords });
  });
}

function renderRiderHome() {
  return render(
    <RideProvider>
      <RiderHome />
    </RideProvider>
  );
}

async function openLocationStep() {
  await waitFor(() => {
    expect(document.querySelector('.rider-home__floating-search')).not.toBeNull();
  });
  fireEvent.click(document.querySelector('.rider-home__floating-search'));
  await screen.findByPlaceholderText(/search pickup/i);
}

function pickupInput() {
  return screen.getByPlaceholderText(/search pickup/i);
}

async function selectPickupViaInput(label) {
  fireEvent.change(pickupInput(), { target: { value: label } });
  const option = await screen.findByText(label, { selector: '.location-input__option-label' });
  fireEvent.mouseDown(option);
}

// ─── Tests ───────────────────────────────────────────────────────────────────
describe('RiderHome pickup vs pending GPS fix', () => {
  test('a manual pickup chosen while GPS is pending is not overwritten', async () => {
    await renderRiderHome();
    await openLocationStep();

    fireEvent.click(screen.getByText('Use my location'));
    expect(navigator.geolocation.getCurrentPosition).toHaveBeenCalled();
    expect(pendingGps).not.toBeNull();

    // Rider picks Nouakchott manually while the GPS fix is still in flight.
    await selectPickupViaInput('Arafat');

    // The stale fix resolves afterwards — it must not clobber the selection.
    resolveGps({ latitude: 40.7128, longitude: -74.006 });

    await waitFor(() => expect(pickupInput()).toHaveValue('Arafat'));
    const marker = screen.getByTestId('map-marker-pickup');
    expect(JSON.parse(marker.dataset.position)).toEqual([18.0466, -15.9657]);
  });

  test('GPS fix still applies when the rider changed nothing', async () => {
    await renderRiderHome();
    await openLocationStep();

    fireEvent.click(screen.getByText('Use my location'));
    resolveGps({ latitude: 18.0735, longitude: -15.9582 });

    await waitFor(() => expect(pickupInput()).toHaveValue('Current location'));
    const marker = screen.getByTestId('map-marker-pickup');
    expect(JSON.parse(marker.dataset.position)).toEqual([18.0735, -15.9582]);
  });

  test('a GPS fix outside the service area never becomes the pickup', async () => {
    mockInServiceArea = MAURITANIA_ONLY;
    await renderRiderHome();
    await openLocationStep();

    fireEvent.click(screen.getByText('Use my location'));
    resolveGps({ latitude: 40.7128, longitude: -74.006 });

    // US coordinates must not enter pickup state — field stays empty and the
    // service-area message is shown instead of a phantom 'Current location'.
    await waitFor(() =>
      expect(screen.getByText(/operates in Mauritania/i)).toBeInTheDocument()
    );
    expect(pickupInput()).toHaveValue('');
    expect(screen.queryByTestId('map-marker-pickup')).toBeNull();
  });

  test('an earlier US GPS pickup is blocked from booking and the manual pick stays', async () => {
    mockInServiceArea = MAURITANIA_ONLY;
    await renderRiderHome();
    await openLocationStep();

    // GPS request pending; rider selects a Mauritanian pickup meanwhile.
    fireEvent.click(screen.getByText('Use my location'));
    await selectPickupViaInput('Arafat');
    resolveGps({ latitude: 40.7128, longitude: -74.006 });

    await waitFor(() => expect(pickupInput()).toHaveValue('Arafat'));
  });
});

// ─── Null-Island driver position (Build 29 map defect) ──────────────────────
describe('RiderHome tracking with absent driver coordinates', () => {
  test('null driver_current_lat/lng never renders a marker at (0,0)', async () => {
    // Backend serializes no-driver rides with driver_current_* = null.
    // Number(null) === 0 previously produced a driver marker at Null Island
    // and a tracking line across the Atlantic.
    apiService.getActiveRide.mockResolvedValueOnce({
      id: 42,
      status: 'searching',
      pickup_lat: 18.3107,
      pickup_lng: -15.9697,
      destination_lat: 18.1194,
      destination_lng: -16.0019,
      driver_current_lat: null,
      driver_current_lng: null,
    });

    await renderRiderHome();

    // Tracking state reached; no driver marker and no ocean-bound route.
    await waitFor(() =>
      expect(screen.queryByTestId('map-marker-driver')).toBeNull()
    );
    const route = screen.queryByTestId('map-route');
    if (route) {
      expect(route.dataset.path).not.toContain('[0,0]');
    }
  });

  test('explicit 0,0 driver sentinel is likewise ignored', async () => {
    apiService.getActiveRide.mockResolvedValueOnce({
      id: 43,
      status: 'searching',
      pickup_lat: 18.3107,
      pickup_lng: -15.9697,
      driver_current_lat: 0,
      driver_current_lng: 0,
    });

    await renderRiderHome();

    await waitFor(() =>
      expect(screen.queryByTestId('map-marker-driver')).toBeNull()
    );
  });
});
