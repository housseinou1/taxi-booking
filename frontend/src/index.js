import React from "react";
import ReactDOM from "react-dom/client";
import "./design-system";
import "./index.css";
import "./rider/lyft-rider.css";
import "./i18n";
import App from "./App";
import { ThemeProvider as YalaThemeProvider } from "./design-system";
import { initFrontendSentry } from "./monitoring/sentry";
import {
  getAppType,
  initNativeAppType,
  isDeliveryAppInstall,
  isDeliveryNativeApp,
  isNative,
  isTaxiDriverContext,
} from "./native/platform";
import {
  SPLASH_HARD_CAP_MS,
  getSplashBackgroundColor,
  hideNativeSplash,
} from "./native/splash";

const rootElement = document.getElementById("root");
const root = ReactDOM.createRoot(rootElement);

function renderApp() {
  root.render(
    <React.StrictMode>
      <YalaThemeProvider>
        <App />
      </YalaThemeProvider>
    </React.StrictMode>
  );
}

function showBootPlaceholder() {
  // Painted behind the native splash screen while the bundle boots. It is
  // deliberately text-free and uses the approved splash colour, so it can never
  // read as an intermediate "loading" screen: the user either sees the native
  // splash on top of it, or the same brand colour for the few frames before
  // React paints the destination.
  rootElement.innerHTML = `<div style="min-height:100vh;background:${getSplashBackgroundColor()};"></div>`;
}


async function loadAppTheme() {
  const appType = getAppType();

  if (isDeliveryNativeApp() || isDeliveryAppInstall()) {
    await import("./delivery/delivery-uber.css");
    document.documentElement.classList.add("yala-app--delivery");
    return;
  }

  if (appType === "driver" || isTaxiDriverContext()) {
    await import("./driver/driver-theme.css");
    document.documentElement.classList.add("yala-app--driver");
    return;
  }

  document.documentElement.classList.add("yala-app--rider");
}

async function bootstrap() {
  // Hard cap on the native splash screen. App.js hides it as soon as the
  // secure-session verdict is in (normally well under a second), so this timer
  // only fires if the web layer itself cannot boot. Without it a broken bundle
  // would leave the splash on screen forever.
  window.setTimeout(() => {
    hideNativeSplash();
  }, SPLASH_HARD_CAP_MS);

  await initFrontendSentry();

  if (isNative()) {
    showBootPlaceholder();
    await initNativeAppType();
  }

  await loadAppTheme();
  renderApp();

  const isLocalhost =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname === "";

  // Only register service worker in browser/PWA mode, not local development or Capacitor native apps.
  if ("serviceWorker" in navigator && !isNative() && !isLocalhost) {
    window.addEventListener("load", async () => {
      try {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          registrations
            .filter((registration) => {
              const scriptUrl = registration.active?.scriptURL || "";
              return scriptUrl.includes("/sw.js") && !scriptUrl.includes("v5");
            })
            .map((registration) => registration.unregister())
        );
        await navigator.serviceWorker.register("/sw.js?v=5");
      } catch (error) {
        console.log("Service worker registration failed:", error);
      }
    });
  } else if ("serviceWorker" in navigator) {
    // Unregister stale service workers in native and local development contexts.
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      registrations.forEach((registration) => registration.unregister());
    });
  }
}

bootstrap();
