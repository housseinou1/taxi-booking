import {
  ANDROID_FALLBACK_INSETS,
  applySafeArea,
  ensureViewportFitCover,
  resolveSafeArea,
} from "./safeArea";

describe("safeArea", () => {
  afterEach(() => {
    document.head.innerHTML = "";
    document.documentElement.removeAttribute("style");
  });

  it("adds viewport-fit=cover once", () => {
    document.head.innerHTML = '<meta name="viewport" content="width=device-width, initial-scale=1">';
    expect(ensureViewportFitCover(document)).toBe(true);
    expect(document.querySelector('meta[name="viewport"]').getAttribute("content")).toBe(
      "width=device-width, initial-scale=1, viewport-fit=cover"
    );
    expect(ensureViewportFitCover(document)).toBe(false);
  });

  it("does nothing without a viewport meta tag", () => {
    expect(ensureViewportFitCover(document)).toBe(false);
  });

  it("keeps the measured insets (iOS notch)", () => {
    const measured = { top: 59, right: 0, bottom: 34, left: 0 };
    expect(resolveSafeArea({ measured, platform: "ios", userAgent: "iPhone" })).toEqual(measured);
  });

  it("uses a system-bar fallback on Android 15+ when the web view reports nothing", () => {
    const measured = { top: 0, right: 0, bottom: 0, left: 0 };
    expect(
      resolveSafeArea({ measured, platform: "android", userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9)" })
    ).toEqual(ANDROID_FALLBACK_INSETS);
  });

  it("does not override measured Android insets and ignores older Android versions", () => {
    const reported = { top: 40, right: 0, bottom: 16, left: 0 };
    expect(
      resolveSafeArea({ measured: reported, platform: "android", userAgent: "Android 15" })
    ).toEqual(reported);
    const none = { top: 0, right: 0, bottom: 0, left: 0 };
    expect(resolveSafeArea({ measured: none, platform: "android", userAgent: "Android 13" })).toEqual(none);
  });

  it("publishes the insets as CSS variables", () => {
    applySafeArea({ top: 59.4, right: 0, bottom: 34, left: 0 });
    const style = document.documentElement.style;
    expect(style.getPropertyValue("--yala-safe-top")).toBe("59px");
    expect(style.getPropertyValue("--yala-safe-bottom")).toBe("34px");
  });
});
