import { calculateFare } from './fareCalculator';

/**
 * Approved national structure (CEO directive, effective 2026-12-05):
 *   Regular 100 MRU + 10 MRU/km
 *   Confort 110 MRU + 10 MRU/km
 *   XL      120 MRU + 10 MRU/km
 * The backend is authoritative for a real trip; this helper only exists for
 * display/offline fallback and must mirror the same formula exactly.
 */
describe('calculateFare', () => {
  it('calculates regular fare correctly (5 km -> 150 MRU)', () => {
    // base=100, perKm=10, distance=5 => 100 + 5*10 = 150
    expect(calculateFare('regular', 5)).toBe(150);
  });

  it('calculates xl fare correctly (10 km -> 220 MRU)', () => {
    // base=120, perKm=10, distance=10 => 120 + 10*10 = 220
    expect(calculateFare('xl', 10)).toBe(220);
  });

  it('calculates comfort fare correctly (3 km -> 140 MRU)', () => {
    // base=110, perKm=10, distance=3 => 110 + 3*10 = 140
    expect(calculateFare('comfort', 3)).toBe(140);
  });

  it('calculates share fare correctly (unchanged)', () => {
    // base=150, perKm=15, distance=8 => 150 + 8*15 = 270
    expect(calculateFare('share', 8)).toBe(270);
  });

  it('handles zero distance', () => {
    // base=100, perKm=10, distance=0 => 100
    expect(calculateFare('regular', 0)).toBe(100);
  });

  it('handles fractional distances proportionally (no rounding up)', () => {
    // base=100, perKm=10, distance=2.5 => 100 + 25 = 125
    expect(calculateFare('regular', 2.5)).toBe(125);
  });

  it('falls back to regular pricing for unknown ride type', () => {
    expect(calculateFare('unknown', 5)).toBe(150);
  });

  it('handles null distance as 0', () => {
    expect(calculateFare('regular', null)).toBe(100);
  });
});
