// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

// Pin API base in CI so apiConfig does not depend on window.location stubs in other suites.
if (process.env.CI === "true" && !process.env.REACT_APP_API_URL) {
  process.env.REACT_APP_API_URL = "http://127.0.0.1:8000";
}

// Jest/jsdom may omit `fetch`; several tests use jest.spyOn(global, "fetch").
if (typeof globalThis.fetch !== "function") {
  globalThis.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }),
});

jest.mock("react-leaflet", () => {
  const React = require("react");

  return {
    MapContainer: ({ children, ...props }) => (
      <div data-testid="map-container" {...props}>
        {children}
      </div>
    ),
    TileLayer: () => <div data-testid="tile-layer" />,
    Marker: ({ children, ...props }) => (
      <div data-testid="map-marker" {...props}>
        {children}
      </div>
    ),
    Polyline: () => <div data-testid="map-polyline" />,
    useMap: () => ({
      fitBounds: jest.fn(),
      setView: jest.fn(),
    }),
    useMapEvents: jest.fn(),
  };
});

jest.mock("leaflet", () => ({
  divIcon: jest.fn((options) => options),
  DivIcon: jest.fn(function DivIcon(options) {
    Object.assign(this, options);
  }),
  Icon: { Default: { prototype: {}, mergeOptions: jest.fn() } },
  latLngBounds: jest.fn(() => ({
    isValid: () => true,
  })),
}));
