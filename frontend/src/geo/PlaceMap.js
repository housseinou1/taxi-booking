import { MapContainer, Marker, TileLayer, useMapEvents } from "react-leaflet";
import L from "leaflet";

const pin = L.divIcon({
  className: "geo-address__pin",
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function MapClick({ onPick }) {
  useMapEvents({
    click(event) {
      onPick(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

export default function PlaceMap({ center, position, onPick }) {
  const point = position || center;
  return (
    <MapContainer center={point} zoom={14} className="geo-address__map" scrollWheelZoom={false}>
      <TileLayer
        attribution='&copy; OpenStreetMap'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapClick onPick={onPick} />
      {position ? <Marker position={position} icon={pin} /> : null}
    </MapContainer>
  );
}
