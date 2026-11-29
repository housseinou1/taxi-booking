import { getTrackingTarget, shouldRefetchTrackingRoute } from "./trackingRoute";

describe("trackingRoute", () => {
  it("targets pickup before trip starts", () => {
    const target = getTrackingTarget({
      status: "driver_arriving",
      pickup_lat: 18.07,
      pickup_lng: -15.95,
    });
    expect(target).toEqual([18.07, -15.95]);
  });

  it("targets destination during in_progress", () => {
    const target = getTrackingTarget({
      status: "in_progress",
      destination_lat: 18.1,
      destination_lng: -15.94,
      stops: [],
    });
    expect(target).toEqual([18.1, -15.94]);
  });

  it("returns null when backend coordinates are null (Number(null) === 0)", () => {
    // A ride with no coordinate fix serializes null — Number(null) is 0 and
    // would otherwise produce a (0,0) Null-Island target in the ocean.
    expect(
      getTrackingTarget({
        status: "in_progress",
        destination_lat: null,
        destination_lng: null,
        stops: [],
      })
    ).toBeNull();
    expect(
      getTrackingTarget({ status: "searching", pickup_lat: null, pickup_lng: null })
    ).toBeNull();
  });

  it("returns null for explicit 0,0 sentinel coordinates", () => {
    expect(
      getTrackingTarget({
        status: "in_progress",
        destination_lat: 0,
        destination_lng: 0,
        stops: [],
      })
    ).toBeNull();
    expect(
      getTrackingTarget({ status: "searching", pickup_lat: 0, pickup_lng: 0 })
    ).toBeNull();
  });

  it("refetches when driver moved enough", () => {
    const shouldRefetch = shouldRefetchTrackingRoute(
      [18.07, -15.95],
      [18.09, -15.96],
      Date.now(),
    );
    expect(shouldRefetch).toBe(true);
  });

  it("skips refetch when barely moved and interval not elapsed", () => {
    const position = [18.07, -15.95];
    const shouldRefetch = shouldRefetchTrackingRoute(
      position,
      position,
      Date.now() - 1000,
    );
    expect(shouldRefetch).toBe(false);
  });
});
