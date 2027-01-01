import {
  isDeliveryCourierApp,
  isDeliveryUberUI,
  isNativeMobilityApp,
} from "./platform";

describe("native app registration context", () => {
  beforeEach(() => {
    window.__YALA_APP_TYPE__ = undefined;
    localStorage.clear();
  });

  test("rider native app ignores stale courier session", () => {
    window.__YALA_APP_TYPE__ = "rider";
    localStorage.setItem("yala_delivery_courier", "1");

    expect(isNativeMobilityApp()).toBe(true);
    expect(isDeliveryCourierApp()).toBe(false);
    expect(isDeliveryUberUI()).toBe(false);
  });

  test("driver native app ignores stale courier session", () => {
    window.__YALA_APP_TYPE__ = "driver";
    localStorage.setItem("yala_delivery_courier", "1");

    expect(isNativeMobilityApp()).toBe(true);
    expect(isDeliveryCourierApp()).toBe(false);
    expect(isDeliveryUberUI()).toBe(false);
  });

  test("delivery native app stays courier", () => {
    window.__YALA_APP_TYPE__ = "delivery";

    expect(isDeliveryCourierApp()).toBe(true);
    expect(isDeliveryUberUI()).toBe(true);
  });

  test("sticky courier session does not hijack website or admin surfaces", () => {
    window.__YALA_APP_TYPE__ = "web";
    localStorage.setItem("yala_delivery_courier", "1");

    window.history.pushState({}, "", "/");
    expect(isDeliveryCourierApp()).toBe(false);

    window.history.pushState({}, "", "/admin/cities");
    expect(isDeliveryCourierApp()).toBe(false);

    window.history.pushState({}, "", "/about");
    expect(isDeliveryCourierApp()).toBe(false);

    window.history.pushState({}, "", "/delivery/courier");
    expect(isDeliveryCourierApp()).toBe(true);
  });

  test("sticky courier session does not hijack explicit driver surfaces", () => {
    window.__YALA_APP_TYPE__ = "web";
    localStorage.setItem("yala_delivery_courier", "1");

    window.history.pushState({}, "", "/driver");
    expect(isDeliveryCourierApp()).toBe(false);

    window.history.pushState({}, "", "/driver/earnings");
    expect(isDeliveryCourierApp()).toBe(false);

    window.history.pushState({}, "", "/driver-profile");
    expect(isDeliveryCourierApp()).toBe(false);

    // Courier-adjacent surfaces still honor the sticky session.
    window.history.pushState({}, "", "/settings");
    expect(isDeliveryCourierApp()).toBe(true);
  });
});
