import { STARTUP_GATE_TIMEOUT_MS, createStartupGate } from "./startupGate";

describe("createStartupGate — startup can never stay blocked", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("releases the gate when the failsafe fires, without ever authenticating", () => {
    const onSettled = jest.fn();
    createStartupGate({
      hasStoredCredentials: () => true,
      onSettled,
      timeoutMs: STARTUP_GATE_TIMEOUT_MS,
    });

    expect(onSettled).not.toHaveBeenCalled();
    jest.advanceTimersByTime(STARTUP_GATE_TIMEOUT_MS);

    expect(onSettled).toHaveBeenCalledTimes(1);
    // A timeout never proves the session is valid: credentials present means
    // "retry", not "authenticated".
    expect(onSettled.mock.calls[0][0]).toBe(false);
    expect(onSettled.mock.calls[0][1]).toEqual({ reason: "timeout" });
  });

  test("still releases the gate when the storage probe throws (WebView storage unavailable)", () => {
    const onSettled = jest.fn();
    createStartupGate({
      hasStoredCredentials: () => {
        throw new window.DOMException("Storage disabled", "SecurityError");
      },
      onSettled,
      timeoutMs: STARTUP_GATE_TIMEOUT_MS,
    });

    expect(() => jest.advanceTimersByTime(STARTUP_GATE_TIMEOUT_MS)).not.toThrow();
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(onSettled.mock.calls[0][0]).toBe(false);
    expect(onSettled.mock.calls[0][1]).toEqual({ reason: "none" });
  });

  test("an aborted restore that never settles cannot cancel the failsafe", () => {
    // Regression: the old code cleared its failsafe timer in a `finally` block
    // that also ran on `if (!isMounted) return;` early exits, so nothing could
    // ever release the "Checking your secure session..." screen.
    const onSettled = jest.fn();
    const gate = createStartupGate({
      hasStoredCredentials: () => false,
      onSettled,
      timeoutMs: STARTUP_GATE_TIMEOUT_MS,
    });

    // Simulate the async path bailing out without settling.
    jest.advanceTimersByTime(STARTUP_GATE_TIMEOUT_MS - 1);
    expect(onSettled).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(gate.isSettled()).toBe(true);
    expect(onSettled.mock.calls[0][0]).toBe(false);
  });

  test("delivers exactly one verdict even if the restore resolves after the failsafe", () => {
    const onSettled = jest.fn();
    const gate = createStartupGate({
      hasStoredCredentials: () => false,
      onSettled,
      timeoutMs: STARTUP_GATE_TIMEOUT_MS,
    });

    jest.advanceTimersByTime(STARTUP_GATE_TIMEOUT_MS);
    expect(onSettled).toHaveBeenCalledTimes(1);

    expect(gate.settle(true)).toBe(false);
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(onSettled.mock.calls[0][0]).toBe(false);
  });

  test("a restore that wins the race clears the failsafe", () => {
    const onSettled = jest.fn();
    const gate = createStartupGate({
      hasStoredCredentials: () => false,
      onSettled,
      timeoutMs: STARTUP_GATE_TIMEOUT_MS,
    });

    expect(gate.settle(true)).toBe(true);
    jest.advanceTimersByTime(STARTUP_GATE_TIMEOUT_MS * 2);

    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(onSettled.mock.calls[0][0]).toBe(true);
  });

  test("forwards the failure reason so the UI can offer a retry", () => {
    const onSettled = jest.fn();
    const gate = createStartupGate({
      hasStoredCredentials: () => true,
      onSettled,
      timeoutMs: STARTUP_GATE_TIMEOUT_MS,
    });

    gate.settle(false, { reason: "unverified" });

    expect(onSettled).toHaveBeenCalledWith(false, { reason: "unverified" });
  });

  test("dispose only stops the timer after the component unmounts", () => {
    const onSettled = jest.fn();
    const gate = createStartupGate({
      hasStoredCredentials: () => true,
      onSettled,
      timeoutMs: STARTUP_GATE_TIMEOUT_MS,
    });

    gate.dispose();
    jest.advanceTimersByTime(STARTUP_GATE_TIMEOUT_MS * 2);

    expect(onSettled).not.toHaveBeenCalled();
  });
});
