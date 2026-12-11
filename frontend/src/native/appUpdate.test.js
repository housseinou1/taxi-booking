/**
 * Guards the store-update pipeline:
 *   - installed version comes from the native binary,
 *   - the backend verdict decides severity; the store check only confirms
 *     availability to this user,
 *   - fail-open on every failure path,
 *   - "Later" snoozes per version; critical is never snoozed,
 *   - prompts are suppressed during active rides/deliveries/payments.
 */

jest.mock("@capacitor/app", () => ({
  App: { getInfo: jest.fn() },
}));

import { App } from "@capacitor/app";
import {
  UPDATE_SEVERITY,
  checkForAppUpdate,
  clearYalaTransactionFlags,
  getInstalledAppInfo,
  isUpdateSuppressed,
  resetAppUpdateState,
  runUpdate,
  setYalaTransactionActive,
  snoozeUpdate,
} from "./appUpdate";

const SERVER_PAYLOAD = {
  app: "rider",
  platform: "android",
  min_version: "1.0.0",
  latest_version: "1.4.2",
  latest_build: 43,
  update_available: true,
  update_required: false,
  severity: "normal",
  notes: { en: "Bug fixes and improvements." },
  store_url: "https://play.google.com/store/apps/details?id=com.yala.rider.mr",
};

function installCapacitor({
  appId = "com.yala.rider.mr",
  platform = "android",
  plugin = null,
} = {}) {
  window.Capacitor = {
    config: { appId },
    isNativePlatform: () => true,
    getPlatform: () => platform,
    Plugins: plugin ? { CapacitorAppUpdate: plugin } : {},
  };
  return window.Capacitor;
}

function mockServer(payload = SERVER_PAYLOAD) {
  window.fetch = jest.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve(payload) })
  );
}

beforeEach(() => {
  resetAppUpdateState();
  // resetMocks:true in the CRA jest config strips jest.mock factory impls —
  // re-install the native binary info for every test.
  App.getInfo.mockResolvedValue({ id: "com.yala.rider.mr", version: "1.4.0", build: "42" });
  delete window.Capacitor;
  delete window.__YALA_APP_TYPE__;
  delete window.__YALA_APP_VERSION__;
  delete window.__YALA_TRANSACTION_ACTIVE__;
  window.localStorage.clear();
  window.history.replaceState(null, "", "/rider-dashboard");
});

afterEach(() => {
  delete window.Capacitor;
  delete window.__YALA_APP_VERSION__;
  delete window.__YALA_TRANSACTION_ACTIVE__;
  // clearAllMocks only — restoreAllMocks would strip the jest.mock impls.
  jest.clearAllMocks();
});

describe("getInstalledAppInfo", () => {
  test("reads version + build from the native binary and stamps the global", async () => {
    installCapacitor();
    const info = await getInstalledAppInfo();
    expect(info.version).toBe("1.4.0");
    expect(info.build).toBe(42);
    expect(window.__YALA_APP_VERSION__).toBe("1.4.0");
  });
});

describe("checkForAppUpdate", () => {
  test("returns null outside a native container", async () => {
    mockServer();
    await expect(checkForAppUpdate()).resolves.toBeNull();
  });

  test("normal update when installed < approved latest", async () => {
    installCapacitor();
    mockServer();
    const info = await checkForAppUpdate();
    expect(info).not.toBeNull();
    expect(info.severity).toBe(UPDATE_SEVERITY.NORMAL);
    expect(info.latestVersion).toBe("1.4.2");
    expect(info.installedVersion).toBe("1.4.0");
    expect(info.notes.en).toContain("Bug fixes");
  });

  test("returns null when already on the latest approved version", async () => {
    installCapacitor();
    mockServer({ ...SERVER_PAYLOAD, latest_version: "1.4.0" });
    await expect(checkForAppUpdate()).resolves.toBeNull();
  });

  test("critical when installed is below the supported floor", async () => {
    installCapacitor();
    mockServer({ ...SERVER_PAYLOAD, min_version: "1.4.1" });
    const info = await checkForAppUpdate();
    expect(info.severity).toBe(UPDATE_SEVERITY.CRITICAL);
  });

  test("important severity passes through from the server", async () => {
    installCapacitor();
    mockServer({ ...SERVER_PAYLOAD, severity: "important" });
    const info = await checkForAppUpdate();
    expect(info.severity).toBe(UPDATE_SEVERITY.IMPORTANT);
  });

  test("fails open when the endpoint is unreachable", async () => {
    installCapacitor();
    window.fetch = jest.fn(() => Promise.reject(new Error("offline")));
    await expect(checkForAppUpdate()).resolves.toBeNull();
  });

  test("Android: Play saying 'not available to this user' suppresses the prompt", async () => {
    const plugin = {
      getAppUpdateInfo: jest.fn(() =>
        Promise.resolve({ updateAvailability: 1 }) // UPDATE_NOT_AVAILABLE
      ),
    };
    installCapacitor({ plugin });
    mockServer();
    await expect(checkForAppUpdate()).resolves.toBeNull();
    expect(plugin.getAppUpdateInfo).toHaveBeenCalled();
  });

  test("Android: Play confirming availability keeps the prompt", async () => {
    const plugin = {
      getAppUpdateInfo: jest.fn(() =>
        Promise.resolve({
          updateAvailability: 2, // UPDATE_AVAILABLE
          immediateUpdateAllowed: true,
          flexibleUpdateAllowed: true,
        })
      ),
    };
    installCapacitor({ plugin });
    mockServer();
    const info = await checkForAppUpdate();
    expect(info).not.toBeNull();
    expect(info.android.immediateAllowed).toBe(true);
  });

  test("iOS: a storefront still on the old version suppresses the prompt", async () => {
    const plugin = {
      getAppUpdateInfo: jest.fn(() =>
        Promise.resolve({
          updateAvailability: 1,
          availableVersionName: "1.4.0", // App Store hasn't published 1.4.2 yet
        })
      ),
    };
    installCapacitor({ platform: "ios", plugin });
    mockServer();
    await expect(checkForAppUpdate()).resolves.toBeNull();
  });

  test("iOS: prompt shown once the storefront reaches the approved version", async () => {
    const plugin = {
      getAppUpdateInfo: jest.fn(() =>
        Promise.resolve({
          updateAvailability: 2,
          availableVersionName: "1.4.2",
        })
      ),
    };
    installCapacitor({ platform: "ios", plugin });
    mockServer();
    const info = await checkForAppUpdate();
    expect(info).not.toBeNull();
    expect(info.appStoreId).toBe("6840065640");
  });

  test("'Later' snoozes the same version", async () => {
    installCapacitor();
    mockServer();
    await checkForAppUpdate();
    snoozeUpdate("1.4.2", UPDATE_SEVERITY.NORMAL);
    await expect(checkForAppUpdate({ force: true })).resolves.toBeNull();
  });

  test("critical is never snoozed", async () => {
    installCapacitor();
    mockServer({ ...SERVER_PAYLOAD, severity: "critical" });
    snoozeUpdate("1.4.2", UPDATE_SEVERITY.CRITICAL);
    const info = await checkForAppUpdate({ force: true });
    expect(info).not.toBeNull();
    expect(info.severity).toBe(UPDATE_SEVERITY.CRITICAL);
  });

  test("a newer version bypasses an old snooze", async () => {
    installCapacitor();
    mockServer();
    snoozeUpdate("1.4.1", UPDATE_SEVERITY.NORMAL); // dismissed an older release
    const info = await checkForAppUpdate({ force: true });
    expect(info).not.toBeNull();
    expect(info.latestVersion).toBe("1.4.2");
  });
});

describe("isUpdateSuppressed", () => {
  test("transaction flags suppress", () => {
    setYalaTransactionActive("driver-trip", true);
    expect(isUpdateSuppressed()).toBe(true);
    setYalaTransactionActive("driver-trip", false);
    expect(isUpdateSuppressed()).toBe(false);
  });

  test("global flag suppresses", () => {
    window.__YALA_TRANSACTION_ACTIVE__ = true;
    expect(isUpdateSuppressed()).toBe(true);
  });

  test("payment routes suppress", () => {
    window.history.replaceState(null, "", "/rider-payments");
    expect(isUpdateSuppressed()).toBe(true);
    window.history.replaceState(null, "", "/rider-dashboard");
    expect(isUpdateSuppressed()).toBe(false);
  });
});

describe("runUpdate", () => {
  test("iOS opens the official App Store listing", async () => {
    const openAppStore = jest.fn(() => Promise.resolve());
    installCapacitor({
      platform: "ios",
      plugin: { openAppStore, getAppUpdateInfo: jest.fn() },
    });
    const outcome = await runUpdate({
      severity: UPDATE_SEVERITY.NORMAL,
      appStoreId: "6840065640",
      storeUrl: "https://apps.apple.com/us/app/yala-rider/id6840065640",
    });
    expect(outcome).toBe("started");
    expect(openAppStore).toHaveBeenCalledWith({ appId: "6840065640" });
  });

  test("Android critical uses the immediate flow", async () => {
    const performImmediateUpdate = jest.fn(() => Promise.resolve({ code: 0 }));
    installCapacitor({
      plugin: { performImmediateUpdate, getAppUpdateInfo: jest.fn() },
    });
    const outcome = await runUpdate({
      severity: UPDATE_SEVERITY.CRITICAL,
      android: { immediateAllowed: true },
    });
    expect(outcome).toBe("started");
    expect(performImmediateUpdate).toHaveBeenCalled();
  });

  test("Android normal uses the flexible flow and completes on DOWNLOADED", async () => {
    let listener;
    const plugin = {
      getAppUpdateInfo: jest.fn(),
      startFlexibleUpdate: jest.fn(() => Promise.resolve({ code: 0 })),
      completeFlexibleUpdate: jest.fn(() => Promise.resolve()),
      addListener: jest.fn((_event, cb) => {
        listener = cb;
        return Promise.resolve({ remove: jest.fn() });
      }),
    };
    installCapacitor({ plugin });
    const onDownloaded = jest.fn();
    const outcome = await runUpdate(
      { severity: UPDATE_SEVERITY.NORMAL, android: { flexibleAllowed: true } },
      { onDownloaded }
    );
    expect(outcome).toBe("flexible");
    await listener({ installStatus: 11 }); // DOWNLOADED
    expect(onDownloaded).toHaveBeenCalled();
    expect(plugin.completeFlexibleUpdate).toHaveBeenCalled();
  });

  test("falls back to the store URL when the plugin is missing", async () => {
    installCapacitor(); // no CapacitorAppUpdate plugin
    window.open = jest.fn();
    const outcome = await runUpdate({
      severity: UPDATE_SEVERITY.NORMAL,
      storeUrl: "https://play.google.com/store/apps/details?id=com.yala.rider.mr",
    });
    expect(outcome).toBe("started");
    expect(window.open).toHaveBeenCalledWith(
      "https://play.google.com/store/apps/details?id=com.yala.rider.mr",
      "_blank",
      "noopener"
    );
  });
});
