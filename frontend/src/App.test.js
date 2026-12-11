import { render, screen } from "@testing-library/react";
import App from "./App";

test("renders the Yala landing page", () => {
  render(<App />);
  const brandElements = screen.getAllByText(/yala/i);
  expect(brandElements.length).toBeGreaterThan(0);
});

/**
 * Google Play compliance guard for the published privacy policy route.
 *
 * Regression test: /privacy used to render an inline copy of the policy defined
 * inside App.js, which omitted the background-location disclosure. Yala Driver
 * and Yala Delivery both declare ACCESS_BACKGROUND_LOCATION, so the published
 * policy was not compliant. The route must now serve the dedicated
 * legal/PrivacyPolicy component, and it must do so with no account and no session.
 */
test("serves the compliant privacy policy at /privacy without authentication", async () => {
  window.history.pushState({}, "", "/privacy");
  render(<App />);

  expect(
    await screen.findByText(/Yala Rider does not request background location/)
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Location and Background Location" })
  ).toBeInTheDocument();
});

/**
 * The official public address is /privacy, but Google Play listings and printed
 * material still point at /privacy-policy. That legacy address must not fall
 * through to the marketing landing page (which is what used to happen because it
 * was never routed): it has to serve the policy and canonicalise to /privacy.
 */
test("redirects the legacy /privacy-policy address to /privacy", async () => {
  window.history.pushState({}, "", "/privacy-policy");
  render(<App />);

  expect(
    await screen.findByText(/Yala Rider does not request background location/)
  ).toBeInTheDocument();
  expect(window.location.pathname).toBe("/privacy");
});

/**
 * A public legal page must not carry application chrome. Both policy addresses must
 * render the standalone document — no Rider / Driver / Admin / Settings / Logout.
 */
test("privacy policy renders no application navigation", async () => {
  window.history.pushState({}, "", "/privacy");
  const { container } = render(<App />);

  await screen.findByText(/Yala Rider does not request background location/);
  expect(container.querySelector("nav")).toBeNull();
  expect(screen.queryByRole("button", { name: /log ?out/i })).toBeNull();
});

/**
 * The homepage footer must publish the official support address only.
 *
 * Approved privacy requirement (CEO directive): no personal executive name and no
 * personal mailbox may appear in public company branding. The footer used to be
 * asserted with `findByText`, which broke once the same support address started
 * appearing in more than one place (footer + contact block) — that is a content
 * change, not a regression, so the guard is now explicit about what matters:
 * the official address is present and no personal address is rendered anywhere.
 */
test("homepage footer uses the official support email and no personal mailbox", async () => {
  window.history.pushState({}, "", "/");
  const { container } = render(<App />);

  const support = await screen.findAllByText("support@yalataxi.live");
  expect(support.length).toBeGreaterThan(0);

  const html = container.innerHTML;
  expect(html).not.toMatch(/sakhohousseinou@gmail\.com/i);
  expect(html).not.toMatch(/sakho@/i);
  const hero = container.querySelector(".ys-hero-mr");
  expect(hero.textContent).not.toMatch(/Housseinou\s+Sakho/i);
  expect(container.querySelector(".ys-ftr-ceo").textContent).toMatch(/Housseinou Sakho/);
});

afterEach(() => {
  // Restore the default route so the other tests see a clean location.
  window.history.pushState({}, "", "/");
});

