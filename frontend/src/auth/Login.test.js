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
  getAppType: () => "web",
  isDeliveryCourierPath: (path) => path.startsWith("/delivery"),
  isNative: () => false,
}));

const renderAt = (next) => {
  window.history.replaceState({}, "", `/login?next=${encodeURIComponent(next)}`);
  return render(<Login />);
};

describe("reference app login screens", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dir = "ltr";
    document.body.dir = "ltr";
    document.body.classList.remove("sx-rtl");
  });

  test.each([
    ["/rider-dashboard", "Yala Rider", "THIS IS RIDER APP"],
    ["/driver", "Yala Driver", "THIS IS DRIVER APP"],
    ["/delivery/courier", "Yala Delivery", "YALA DELIVERY — COURIER APP"],
  ])("renders the correct identity for %s", (next, title, label) => {
    const { container, unmount } = renderAt(next);
    expect(container.querySelector(".yala-login--reference")).toBeTruthy();
    expect(container.querySelector(".app-login__title").textContent).toContain(title);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText("Email")).toBeInTheDocument();
    expect(screen.getByText("Mot de passe")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /connexion/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /créer un compte/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /terms & conditions/i })).toBeInTheDocument();
    unmount();
  });

  test("toggles password visibility without submitting", () => {
    const { container } = renderAt("/rider-dashboard");
    const password = container.querySelector('input[name="password"]');
    const toggle = screen.getByRole("button", { name: /show password/i });

    expect(password.getAttribute("type")).toBe("password");
    fireEvent.click(toggle);
    expect(password.getAttribute("type")).toBe("text");
    expect(screen.getByRole("button", { name: /hide password/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(screen.getByRole("button", { name: /hide password/i }));
    expect(password.getAttribute("type")).toBe("password");
  });

  test("uses English copy when English is the selected language", () => {
    localStorage.setItem("sx_language_code", "en");
    renderAt("/rider-dashboard");
    expect(screen.getByText("Password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /log in/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create account/i })).toBeInTheDocument();
    expect(screen.getByText(/Sign in as a rider, driver, or admin/i)).toBeInTheDocument();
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
    expect(screen.getByText("هذا تطبيق يالا رايدر")).toBeInTheDocument();
    expect(screen.getByText(/سجّل الدخول كراكب أو سائق أو مسؤول/)).toBeInTheDocument();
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
