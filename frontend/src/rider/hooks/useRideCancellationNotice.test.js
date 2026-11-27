import React from 'react';
import { act, render, screen } from '@testing-library/react';

import useRideCancellationNotice, {
  RIDE_CANCELLED_MESSAGE,
} from './useRideCancellationNotice';

function Harness({ apiRef }) {
  const api = useRideCancellationNotice({ durationMs: 5000 });
  apiRef.current = api;
  return <div data-testid="banner">{api.message}</div>;
}

describe('useRideCancellationNotice', () => {
  let apiRef;

  beforeEach(() => {
    jest.useFakeTimers();
    apiRef = { current: null };
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  function mount() {
    return render(<Harness apiRef={apiRef} />);
  }

  it('shows the cancellation banner once', () => {
    mount();

    act(() => {
      expect(apiRef.current.notifyCancellation(101)).toBe(true);
    });

    expect(screen.getByTestId('banner')).toHaveTextContent(RIDE_CANCELLED_MESSAGE);
  });

  it('ignores duplicate events and never restarts the dismissal timer', () => {
    mount();

    act(() => {
      apiRef.current.notifyCancellation(101);
    });
    act(() => {
      jest.advanceTimersByTime(4000);
    });

    act(() => {
      expect(apiRef.current.notifyCancellation(101)).toBe(false);
      expect(apiRef.current.notifyCancellation('101')).toBe(false);
    });
    expect(screen.getByTestId('banner')).toHaveTextContent(RIDE_CANCELLED_MESSAGE);

    // The original 5s window still closes after 5s total: duplicates did not
    // extend or restart it (the flashing regression).
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('banner').textContent).toBe('');
  });

  it('does not re-show the banner when a duplicate arrives after dismissal', () => {
    mount();

    act(() => {
      apiRef.current.notifyCancellation(101);
    });
    act(() => {
      jest.advanceTimersByTime(5001);
    });
    expect(screen.getByTestId('banner').textContent).toBe('');

    act(() => {
      expect(apiRef.current.notifyCancellation(101)).toBe(false);
    });
    expect(screen.getByTestId('banner').textContent).toBe('');

    // Nothing is pending any more, so no timer can blink the banner later.
    act(() => {
      jest.advanceTimersByTime(10000);
    });
    expect(screen.getByTestId('banner').textContent).toBe('');
  });

  it('shows a fresh banner for a different cancelled ride', () => {
    mount();

    act(() => {
      apiRef.current.notifyCancellation(101);
    });
    act(() => {
      jest.advanceTimersByTime(5001);
    });
    expect(screen.getByTestId('banner').textContent).toBe('');

    act(() => {
      expect(apiRef.current.notifyCancellation(102)).toBe(true);
    });
    expect(screen.getByTestId('banner')).toHaveTextContent(RIDE_CANCELLED_MESSAGE);
  });

  it('deduplicates cancellations that arrive without a ride id', () => {
    mount();

    act(() => {
      expect(apiRef.current.notifyCancellation(null)).toBe(true);
      expect(apiRef.current.notifyCancellation(undefined)).toBe(false);
      expect(apiRef.current.notifyCancellation('')).toBe(false);
    });

    expect(screen.getByTestId('banner')).toHaveTextContent(RIDE_CANCELLED_MESSAGE);
  });

  it('clears a pending dismissal timer on unmount', () => {
    const clearTimeoutSpy = jest.spyOn(window, 'clearTimeout');
    const { unmount } = mount();

    act(() => {
      apiRef.current.notifyCancellation(101);
    });

    unmount();

    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });
});
