import { useEffect } from "react";

import { API_URL } from "../apiConfig";
import { apiRequest } from "./DeliveryShared";
import { isPointInServiceArea } from "../marketConfig";
import { parseGeoCoord } from "../utils/rideGeo";

export default function useCourierLocationReporter({ enabled }) {
  useEffect(() => {
    if (!enabled || !navigator.geolocation) return undefined;

    const report = (position) => {
      const geo = parseGeoCoord(position.coords.latitude, position.coords.longitude);
      if (!geo || !isPointInServiceArea([geo.lat, geo.lng])) {
        // Never upload Null-Island or out-of-area coordinates.
        return;
      }
      apiRequest(`${API_URL}/deliveries/courier/location/`, {
        method: "POST",
        body: JSON.stringify({
          lat: geo.lat,
          lng: geo.lng,
        }),
      }).catch(() => {
        // ignore transient location upload failures
      });
    };

    const watchId = navigator.geolocation.watchPosition(report, () => {}, {
      enableHighAccuracy: true,
      maximumAge: 10000,
      timeout: 15000,
    });

    return () => navigator.geolocation.clearWatch(watchId);
  }, [enabled]);
}
