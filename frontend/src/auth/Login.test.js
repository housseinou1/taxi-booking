import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";

import Login from "./Login";

jest.mock("axios", () => ({
  post: jest.fn(() => Promise.resolve({ data: {} })),
}));

jest.mock("../apiConfig", () => ({
  API_URL: "http://localhost:8000",
  getApiCandidates: (path) => [`http://localhost:8000${path}`],
}));

jest.mock("../native/deviceId", () => ({
  getStableDeviceId: jest.fn(async () => "test-device"),
  getDeviceName: jest.fn(() => "Test Device"),
}));

jest.mock("../native/playIntegrity", () => ({
  submitIntegrityToken: jest.fn(async () => {}),
}));

jest.mock("../nativeHttp", () => ({
  postWithNativeFallback: jest.fn(),
}));

jest.mock("../native/platform", () => ({
  getAppType: () => global.__ysAppType || "web",
  isDeliveryCourierPath: (path) => path.startsWith("/delivery"),
  isNative: () => false,
}));

const renderAt = (next) => {
  window.history.replaceState({}, "", `/login?next=${encodeURIComponent(next)}`);
  return render(<Login />);
};

describe("reference app login screens", () => {
  beforeEach(() => {
    global.__ysAppType = "web";
    localStorage.clear();
    localStorage.setItem("sx_language_code", "fr");
    window.history.replaceState({}, "", "/login");
    document.documentElement.dir = "ltr";
    document.body.dir = "ltr";
    document.body.classList.remove("sx-rtl");
  });

  test.each([
    ["/rider-dashboard", "Yala Rider", "YALA RIDER — APPLICATION CLIENT"],
    ["/driver", "Yala Driver", "YALA DRIVER — APPLICATION CHAUFFEUR"],
    ["/delivery/courier", "Yala Delivery", "YALA DELIVERY — APPLICATION COURSIER"],
  ])("renders the correct identity for %s", (next, title, label) => {
    const { container, unmount } = renderAt(next);
    expect(container.querySelector(".yala-login--reference")).toBeTruthy();
    expect(container.querySelector(".app-login__title").textContent).toContain(title);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText("Adresse e-mail")).toBeInTheDocument();
    expect(screen.getByText("Mot de passe")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /connexion/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /créer un compte/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /conditions générales/i })).toBeInTheDocument();
    unmount();
  });

  test("toggles password visibility without submitting", () => {
    const { container } = renderAt("/rider-dashboard");
    const password = container.querySelector('input[name="password"]');
    const toggle = screen.getByRole("button", { name: /afficher le mot de passe/i });

    expect(password.getAttribute("type")).toBe("password");
    fireEvent.click(toggle);
    expect(password.getAttribute("type")).toBe("text");
    expect(screen.getByRole("button", { name: /masquer le mot de passe/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(screen.getByRole("button", { name: /masquer le mot de passe/i }));
    expect(password.getAttribute("type")).toBe("password");
  });

  test("opens password recovery without changing login behavior", () => {
    const { container } = renderAt("/rider-dashboard");
    fireEvent.click(screen.getByRole("button", { name: /mot de passe oublié/i }));
    expect(container.querySelector('input[name="reset-identifier"]')).toBeTruthy();
    expect(container.querySelector('input[name="password"]')).toBeNull();
  });

  test("uses English copy when English is the selected language", () => {
    localStorage.setItem("sx_language_code", "en");
    renderAt("/rider-dashboard");
    expect(screen.getByText("Password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /log in/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create account/i })).toBeInTheDocument();
    expect(screen.getByText("Sign in as a rider")).toBeInTheDocument();
  });

  test.each([
    ["/rider-dashboard", "Connectez-vous comme client"],
    ["/driver", "Connectez-vous comme chauffeur"],
    ["/delivery/courier", "Connectez-vous comme coursier"],
  ])("uses the role-specific French subtitle for %s", (next, subtitle) => {
    renderAt(next);
    expect(screen.getByText(subtitle)).toBeInTheDocument();
    expect(screen.queryByText(/client, chauffeur ou admin/i)).toBeNull();
    expect(screen.getAllByRole("button", { name: /créer un compte/i })).toHaveLength(1);
  });

  test.each([
    ["/rider-dashboard", "Sign in as a rider"],
    ["/driver", "Sign in as a driver"],
    ["/delivery/courier", "Sign in as a courier"],
  ])("uses the role-specific English subtitle for %s", (next, subtitle) => {
    localStorage.setItem("sx_language_code", "en");
    renderAt(next);
    expect(screen.getByText(subtitle)).toBeInTheDocument();
    expect(screen.queryByText(/rider, driver, or admin/i)).toBeNull();
    expect(screen.getAllByRole("button", { name: /create account/i })).toHaveLength(1);
  });

  test.each([
    ["rider", "Yala Rider", "Connectez-vous comme client", "/yala-rider-logo.png"],
    ["driver", "Yala Driver", "Connectez-vous comme chauffeur", "/yala-driver-logo.png"],
    ["delivery", "Yala Delivery", "Connectez-vous comme coursier", "/yala-delivery-login-logo.svg"],
  ])("native %s app renders the reference login without a next route", (appType, title, subtitle, logo) => {
    global.__ysAppType = appType;
    const { container } = render(<Login />);
    expect(container.querySelector(".yala-login--reference")).toBeTruthy();
    expect(container.querySelector(".app-login__title").textContent).toContain(title);
    expect(screen.getByText(subtitle)).toBeInTheDocument();
    expect(container.querySelector(".app-login__logo").getAttribute("src")).toBe(logo);
    expect(screen.getAllByRole("button", { name: /créer un compte/i })).toHaveLength(1);
  });

  test("uses Arabic copy and RTL direction when Arabic is selected", () => {
    localStorage.setItem("sx_language_code", "ar");
    document.documentElement.dir = "rtl";
    document.body.dir = "rtl";
    document.body.classList.add("sx-rtl");
    renderAt("/rider-dashboard");
    expect(screen.getByText("البريد الإلكتروني")).toBeInTheDocument();
    expect(screen.getByText("كلمة المرور")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تسجيل الدخول" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "إنشاء حساب" })).toBeInTheDocument();
    expect(screen.getByText("YALA RIDER — تطبيق العميل")).toBeInTheDocument();
    expect(screen.getByText("سجّل الدخول بصفتك عميلاً")).toBeInTheDocument();
    expect(document.documentElement.dir).toBe("rtl");
  });

  test.each([
    ["/rider-dashboard", "سجّل الدخول بصفتك عميلاً"],
    ["/driver", "سجّل الدخول بصفتك سائقاً"],
    ["/delivery/courier", "سجّل الدخول بصفتك مندوب توصيل"],
  ])("uses the role-specific Arabic subtitle for %s", (next, subtitle) => {
    localStorage.setItem("sx_language_code", "ar");
    renderAt(next);
    expect(screen.getByText(subtitle)).toBeInTheDocument();
    expect(document.documentElement.dir).toBe("rtl");
  });

  test("keeps the admin login outside the reference screen", () => {
    window.history.replaceState({}, "", "/login?next=%2Fadmin");
    const { container } = render(<Login />);
    expect(container.querySelector(".yala-login--reference")).toBeNull();
    expect(container.querySelector(".yala-login--admin")).toBeTruthy();
  });

  test("still submits the existing authentication payload", async () => {
    axios.post.mockResolvedValueOnce({
      data: {
        access: "access-token",
        refresh: "refresh-token",
        role: "rider",
        email: "rider@example.com",
      },
    });
    const onLogin = jest.fn();
    window.history.replaceState({}, "", "/login?next=%2Frider-dashboard");
    const { container: formContainer } = render(<Login onLogin={onLogin} />);
    fireEvent.change(formContainer.querySelector('input[type="email"]'), {
      target: { value: "rider@example.com" },
    });
    fireEvent.change(formContainer.querySelector('input[name="password"]'), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: /connexion/i }));

    await waitFor(() => expect(onLogin).toHaveBeenCalledTimes(1));
    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining("/auth/login/"),
      expect.objectContaining({
        email: "rider@example.com",
        password: "secret",
      }),
      expect.any(Object)
    );
  });
});
