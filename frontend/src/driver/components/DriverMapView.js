import React, { useEffect, useId, useMemo } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Polyline,
  Polygon,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "./DriverMapView.css";
import L from "leaflet";

// Fix default marker icon issue with webpack.
// `L.Icon.Default` is not always available (e.g. under jsdom in tests), so guard the
// patch rather than crashing on module load.
if (L?.Icon?.Default?.prototype) {
  delete L.Icon.Default.prototype._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl:
      "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
    iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
    shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  });
}

/**
 * Driver position marker - professional Yala driver mark.
 */
const driverIcon = new L.DivIcon({
  className: "driver-map-marker",
  html: `<div style="width:36px;height:36px;border-radius:50%;background:#0B1220;border:3px solid #00A651;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.3)"><span style="font-size:12px;font-weight:900;color:#fff;letter-spacing:.02em">YD</span></div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});

export const deliveryCourierIcon = new L.DivIcon({
  className: "driver-map-marker delivery-courier-marker",
  html: `<div style="width:36px;height:36px;border-radius:50%;background:#1a1d24;border:3px solid #FF6B00;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 12px rgba(255,107,0,0.35)"><span style="font-size:11px;font-weight:900;color:#FF6B00;letter-spacing:.02em">🚚</span></div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});

/**
 * Pickup marker - green circle
 */
const pickupIcon = new L.DivIcon({
  className: "driver-map-marker",
  html: `<div style="width:28px;height:28px;border-radius:50%;background:#00A651;border:2px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.3)"><div style="width:10px;height:10px;border-radius:50%;background:#fff"></div></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

/**
 * Destination marker - red circle
 */
const destinationIcon = new L.DivIcon({
  className: "driver-map-marker",
  html: `<div style="width:28px;height:28px;border-radius:50%;background:#EF4444;border:2px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.3)"><div style="width:10px;height:10px;border-radius:50%;background:#fff"></div></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const stopIcon = new L.DivIcon({
  className: "driver-map-marker",
  html: `<div style="width:24px;height:24px;border-radius:50%;background:#F59E0B;border:2px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,0.3);font-size:10px;font-weight:800;color:#fff">S</div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

/**
 * Auto-centers map on driver position when no active ride
 */
function MapAutoCenter({ position, recenterToken = 0 }) {
  const map = useMap();
  useEffect(() => {
    if (position) {
      map.setView(position, map.getZoom(), { animate: true });
    }
  }, [position, map, recenterToken]);
  return null;
}

/**
 * Fits map bounds to show all relevant points during active ride
 */
function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points && points.length >= 2) {
      const bounds = L.latLngBounds(points);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [50, 50], animate: true });
      }
    }
  }, [points, map]);
  return null;
}

/**
 * Inner map shell — remounted as a whole when mapKey changes so Leaflet never
 * reuses the same DOM container across instances.
 */
function DriverMapCanvas({
  mapKey,
  center,
  driverPosition,
  activeRide,
  busyAreas,
  routePath,
  fitPoints,
  rideStops,
  courierMarkerIcon = null,
  routeColor = "#0B1220",
  recenterToken = 0,
}) {
  return (
    <div className="driver-map-container" data-testid="driver-map-container">
      <MapContainer
        key={mapKey}
        center={center}
        zoom={14}
        style={{ width: "100%", height: "100%" }}
        zoomControl={false}
        attributionControl={false}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />

        {!activeRide && driverPosition ? (
          <MapAutoCenter position={driverPosition} recenterToken={recenterToken} />
        ) : null}
        {activeRide && fitPoints ? <FitBounds points={fitPoints} /> : null}

        {driverPosition ? <Marker position={driverPosition} icon={courierMarkerIcon || driverIcon} /> : null}

        {activeRide?.pickup_lat && activeRide?.pickup_lng ? (
          <Marker position={[activeRide.pickup_lat, activeRide.pickup_lng]} icon={pickupIcon} />
        ) : null}

        {activeRide?.destination_lat && activeRide?.destination_lng ? (
          <Marker
            position={[activeRide.destination_lat, activeRide.destination_lng]}
            icon={destinationIcon}
          />
        ) : null}

        {rideStops.map((stop, index) =>
          stop.latitude && stop.longitude ? (
            <Marker
              key={stop.id || `stop-${index}`}
              position={[stop.latitude, stop.longitude]}
              icon={stopIcon}
            />
          ) : null
        )}

        {routePath && routePath.length > 1 ? (
          <Polyline
            positions={routePath}
            pathOptions={{
              color: routeColor,
              weight: 5,
              opacity: 0.85,
              lineCap: "round",
              lineJoin: "round",
            }}
          />
        ) : null}

        {busyAreas
          ? busyAreas.map((area, index) => (
              <Polygon
                key={`busy-area-${index}`}
                positions={area.coordinates || area}
                pathOptions={{
                  color: area.color || "#FF6B35",
                  fillColor: area.fillColor || area.color || "#FF6B35",
                  fillOpacity: area.fillOpacity || 0.15,
                  weight: 2,
                  opacity: 0.6,
                }}
              />
            ))
          : null}
      </MapContainer>
    </div>
  );
}

/**
 * DriverMapView - Full-screen Leaflet map for the driver dashboard.
 *
 * Props:
 * - driverPosition: [lat, lng] - current driver GPS position
 * - activeRide: object with pickup_lat/lng, destination_lat/lng
 * - busyAreas: array of polygon coordinates [[lat,lng], ...]
 * - routePath: array of [lat, lng] coordinates for route polyline
 */
export default function DriverMapView({
  driverPosition,
  activeRide,
  busyAreas = [],
  routePath = [],
  courierMarkerIcon = null,
  routeColor = "#0B1220",
  recenterToken = 0,
}) {
  const instanceId = useId();
  const center = driverPosition || [18.0735, -15.9582];
  const mapKey = activeRide?.id ? `ride-${activeRide.id}` : instanceId;

  const fitPoints = useMemo(() => {
    if (!activeRide) return null;
    const points = [];
    if (activeRide.pickup_lat && activeRide.pickup_lng) {
      points.push([activeRide.pickup_lat, activeRide.pickup_lng]);
    }
    if (Array.isArray(activeRide.stops)) {
      [...activeRide.stops]
        .sort((left, right) => Number(left.stop_order || 0) - Number(right.stop_order || 0))
        .forEach((stop) => {
          if (stop.latitude && stop.longitude) {
            points.push([stop.latitude, stop.longitude]);
          }
        });
    }
    if (activeRide.destination_lat && activeRide.destination_lng) {
      points.push([activeRide.destination_lat, activeRide.destination_lng]);
    }
    if (driverPosition) points.push(driverPosition);
    return points.length >= 2 ? points : null;
  }, [activeRide, driverPosition]);

  const rideStops = useMemo(() => {
    if (!Array.isArray(activeRide?.stops)) return [];
    return [...activeRide.stops].sort(
      (left, right) => Number(left.stop_order || 0) - Number(right.stop_order || 0)
    );
  }, [activeRide]);

  return (
    <DriverMapCanvas
      key={mapKey}
      mapKey={mapKey}
      center={center}
      driverPosition={driverPosition}
      activeRide={activeRide}
      busyAreas={busyAreas}
      routePath={routePath}
      fitPoints={fitPoints}
      rideStops={rideStops}
      courierMarkerIcon={courierMarkerIcon}
      routeColor={routeColor}
      recenterToken={recenterToken}
    />
  );
}
