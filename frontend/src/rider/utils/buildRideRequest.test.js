import { buildRideRequest } from './buildRideRequest';

describe('buildRideRequest', () => {
  const validState = {
    pickup: { label: 'Sebkha', position: [18.0735, -15.9582] },
    destination: { label: 'Toujounine', position: [18.0896, -15.9754] },
    stops: [
      { label: 'Ksar', position: [18.1002, -15.9631] },
    ],
    rideType: 'regular',
    fare: 300,
    routeInfo: { distanceKm: 5, etaMinutes: 10 },
    promoCode: 'YALA20',
  };

  it('transforms valid booking state into API payload', () => {
    const payload = buildRideRequest(validState);
    expect(payload).toEqual({
      pickup_latitude: 18.0735,
      pickup_longitude: -15.9582,
      pickup_address: 'Sebkha',
      destination_latitude: 18.0896,
      destination_longitude: -15.9754,
      destination_address: 'Toujounine',
      stops: [{
        latitude: 18.1002,
        longitude: -15.9631,
        location_name: 'Ksar',
        stop_order: 1,
      }],
      ride_type: 'regular',
      distance_km: 5,
      estimated_fare: 300,
      promo_code: 'YALA20',
    });
  });

  it('omits promo_code when not provided', () => {
    const state = { ...validState, promoCode: undefined };
    const payload = buildRideRequest(state);
    expect(payload.promo_code).toBeUndefined();
  });

  it('handles empty stops array', () => {
    const state = { ...validState, stops: [] };
    const payload = buildRideRequest(state);
    expect(payload.stops).toEqual([]);
  });

  it('handles multiple stops', () => {
    const state = {
      ...validState,
      stops: [
        { label: 'Stop1', position: [18.05, -15.95] },
        { label: 'Stop2', position: [18.06, -15.96] },
        { label: 'Stop3', position: [18.07, -15.97] },
      ],
    };
    const payload = buildRideRequest(state);
    expect(payload.stops).toHaveLength(3);
  });

  it('ignores stops without coordinates', () => {
    const state = {
      ...validState,
      stops: [
        { label: 'Incomplete', position: null },
        { label: 'Stop2', position: [18.06, -15.96] },
      ],
    };
    const payload = buildRideRequest(state);
    expect(payload.stops).toHaveLength(1);
    expect(payload.stops[0].location_name).toBe('Stop2');
  });

  it('returns null when booking state is null', () => {
    expect(buildRideRequest(null)).toBeNull();
  });

  it('returns null when pickup is missing', () => {
    const state = { ...validState, pickup: null };
    expect(buildRideRequest(state)).toBeNull();
  });

  it('returns null when destination is missing', () => {
    const state = { ...validState, destination: null };
    expect(buildRideRequest(state)).toBeNull();
  });

  it('returns null when rideType is missing', () => {
    const state = { ...validState, rideType: null };
    expect(buildRideRequest(state)).toBeNull();
  });

  it('computes distance_km from coordinates when routeInfo is missing', () => {
    const state = { ...validState, routeInfo: null };
    const payload = buildRideRequest(state);
    expect(payload.distance_km).toBeGreaterThanOrEqual(0.1);
  });

  it('falls back to coordinate distance when route distance is too small', () => {
    const state = { ...validState, routeInfo: { distanceKm: 0, etaMinutes: 1 } };
    const payload = buildRideRequest(state);
    expect(payload.distance_km).toBeGreaterThanOrEqual(0.1);
  });

  it('falls back to coordinate distance when route distance is too large', () => {
    // The transform accepts routed distances up to 500 km (see
    // resolveBookingDistanceKm / Property 4, which exercises 0–500 km), so the
    // out-of-range scenario must exceed that cap to be "too large".
    const state = { ...validState, routeInfo: { distanceKm: 600, etaMinutes: 1 } };
    const payload = buildRideRequest(state);
    expect(payload.distance_km).toBeGreaterThanOrEqual(0.1);
    expect(payload.distance_km).toBeLessThanOrEqual(200);
  });

  it('uses minimum valid distance when coordinates cannot resolve a distance', () => {
    const state = {
      ...validState,
      routeInfo: { distanceKm: 250, etaMinutes: 1 },
      pickup: { label: 'Sebkha', position: [18.0735, -15.9582] },
      destination: { label: 'Unknown', position: null },
    };

    expect(buildRideRequest(state)).toBeNull();
  });

  it('defaults estimated_fare to 0 when fare is missing', () => {
    const state = { ...validState, fare: undefined };
    const payload = buildRideRequest(state);
    expect(payload.estimated_fare).toBe(0);
  });

  it('does not send a display city label as a city id', () => {
    const state = { ...validState, city: 'Nouakchott' };
    const payload = buildRideRequest(state);
    expect(payload.city).toBeUndefined();
    expect(payload.city_slug).toBeUndefined();
  });

  it('forwards an authoritative city id and slug when supplied', () => {
    const state = { ...validState, cityId: 1, citySlug: 'nouakchott' };
    const payload = buildRideRequest(state);
    expect(payload.city).toBe(1);
    expect(payload.city_slug).toBe('nouakchott');
  });
});
