/**
 * Guards the startup contract between the native splash screen and the web
 * layer:
 *
 *   - the approved splash stays up until App.js explicitly hides it,
 *   - hiding is idempotent and can never throw (a failed hide must not break
 *     startup),
 *   - on the web the helpers are inert no-ops.
 */

import {
  SPLASH_HARD_CAP_MS,
  getSplashBackgroundColor,
  hideNativeSplash,
  resetSplashState,
} from "./splash";

function installCapacitor({ appId = "com.yala.driver.mr", hide } = {}) {
  window.Capacitor = {
    config: { appId },
    isNativePlatform: () => true,
    Plugins: {
      SplashScreen: {
        hide: hide || jest.fn(() => Promise.resolve()),
      },
    },
  };
  return window.Capacitor;
}

describe("native splash control", () => {
  beforeEach(() => {
    resetSplashState();
    delete window.Capacitor;
    delete window.__YALA_APP_TYPE__;
  });

  afterEach(() => {
    resetSplashState();
    delete window.Capacitor;
    delete window.__YALA_APP_TYPE__;
  });

  test("is a no-op in the browser (no Capacitor runtime)", async () => {
    await expect(hideNativeSplash()).resolves.toBe(false);
  });

  test("hides the approved splash screen exactly once", async () => {
    const hide = jest.fn(() => Promise.resolve());
    installCapacitor({ hide });

    await expect(hideNativeSplash()).resolves.toBe(true);
    await expect(hideNativeSplash()).resolves.toBe(true);

    expect(hide).toHaveBeenCalledTimes(1);
    // No fade animation: the destination is already painted underneath.
    expect(hide).toHaveBeenCalledWith({ fadeOutDuration: 0 });
  });

  test("a failed hide never rejects and can be retried", async () => {
    const hide = jest
      .fn()
      .mockRejectedValueOnce(new Error("activity finishing"))
      .mockResolvedValueOnce(undefined);
    installCapacitor({ hide });

    await expect(hideNativeSplash()).resolves.toBe(false);
    await expect(hideNativeSplash()).resolves.toBe(true);
    expect(hide).toHaveBeenCalledTimes(2);
  });

  test("never hides the splash while the runtime is not native", async () => {
    const hide = jest.fn(() => Promise.resolve());
    window.Capacitor = {
      config: { appId: "com.yala.rider.mr" },
      isNativePlatform: () => false,
      Plugins: { SplashScreen: { hide } },
    };

    await expect(hideNativeSplash()).resolves.toBe(false);
    expect(hide).not.toHaveBeenCalled();
  });

  test("uses a hard cap that is longer than the startup session budget", () => {
    // 10 s is the startup gate ceiling; the native backstop must be after it so
    // the retry screen wins the race instead of a bare splash colour.
    expect(SPLASH_HARD_CAP_MS).toBeGreaterThan(10000);
  });

  test("matches the approved splash colour of each application", () => {
    installCapacitor({ appId: "com.yala.rider.mr" });
    expect(getSplashBackgroundColor()).toBe("#00A651");

    installCapacitor({ appId: "com.yala.driver.mr" });
    expect(getSplashBackgroundColor()).toBe("#0B1220");
  });
});
