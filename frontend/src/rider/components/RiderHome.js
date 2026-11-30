import React, { useEffect, useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useRide } from '../context/RideContext';
import useRideCancellationNotice from '../hooks/useRideCancellationNotice';
import MapView from './MapView';
import BottomSheet from './BottomSheet';
import ServiceHub from './ServiceHub';
import LocationInput from './LocationInput';
import RideTypeSelector from './RideTypeSelector';
import BookingConfirmation from './BookingConfirmation';
import RideTracker from './RideTracker';
import RideChat from '../../components/RideChat';
import PostRidePayRate from './PostRidePayRate';
import SafetyEmergencyPanel from '../../safety/SafetyEmergencyPanel';
import TripSafetyPrompt from '../../safety/TripSafetyPrompt';
import useTripSafetyMonitor from '../../safety/useTripSafetyMonitor';
import RiderHamburgerMenu from './RiderHamburgerMenu';
import wsService, { resetWsConnection } from '../services/wsService';
import { resetAuthRedirectFlag } from '../../auth/authenticatedApi';
import routeService from '../services/routeService';
import apiService from '../services/apiService';
import { calculateFare } from '../utils/fareCalculator';
import { buildRideRequest } from '../utils/buildRideRequest';
import { fetchLegalStatus, acceptRideLegal } from '../../legal/legalApi';
import { readStoredPaymentMethod, storePaymentMethod } from '../utils/paymentMethods';
import { redirectIfLegalResignRequired } from '../../legal/legalVersionGate';
import { useRiderLegalAcceptance } from '../../legal/components/RiderTermsAcceptance';
import { MARKET, isPointInServiceArea } from '../../marketConfig';
import RouteTimeline, { buildBookingRoutePoints } from '../../components/RouteTimeline';
import { getNextPendingStop } from '../../driver/components/MultiStopProgress';
import './RiderHome.css';

const ACTIVE_RIDE_STATUSES = new Set([
  'requested',
  'pending',
  'accepted',
  'driver_arriving',
  'driver_arrived',
  'in_progress',
]);

const RIDE_TYPE_LABELS = {
  regular: 'Regular',
  comfort: 'Comfort',
  xl: 'XL',
  share: 'Share',
};
const MAX_STOPS = 3;

function hasValidLocation(location) {
  return (
    location &&
    Array.isArray(location.position) &&
    location.position.length === 2 &&
    Number.isFinite(Number(location.position[0])) &&
    Number.isFinite(Number(location.position[1]))
  );
}

function RouteSummary({ pickup, destination, stops, onEdit, onAddStop, canAddStop }) {
  const { t } = useTranslation();
  const routePoints = buildBookingRoutePoints({ pickup, stops, destination });

  return (
    <div className="rider-home__route-summary">
      <div className="rider-home__route-summary-header">
        <span>{t('riderHome.yourRoute', 'Your route')}</span>
        <button type="button" className="rider-home__route-edit" onClick={onEdit}>
          {t('riderHome.edit', 'Edit')}
        </button>
      </div>
      <RouteTimeline points={routePoints} compact />
      {canAddStop && onAddStop && (
        <button type="button" className="rider-home__add-stop-btn" onClick={onAddStop}>
          + {t('riderHome.addStop', 'Add stop')}
        </button>
      )}
    </div>
  );
}

// Number(null) is 0, so absent backend coordinates must be checked for
// null/undefined BEFORE conversion — otherwise a ride with no driver fix
// silently renders a marker at Null Island (0,0, Gulf of Guinea).
function isUsableCoordinate(value) {
  return value !== null && value !== undefined && Number.isFinite(Number(value));
}

function isNullIsland(lat, lng) {
  // (0,0) is never a real driver/ride position — it is the backend's
  // "no coordinate" sentinel leaking through as a finite number.
  return Math.abs(lat) < 0.01 && Math.abs(lng) < 0.01;
}

function getDriverPositionFromRide(ride) {
  const { driver_current_lat: lat, driver_current_lng: lng } = ride || {};
  if (!isUsableCoordinate(lat) || !isUsableCoordinate(lng)) return null;
  const pair = [Number(lat), Number(lng)];
  return isNullIsland(pair[0], pair[1]) ? null : pair;
}

function getCoordinatePair(lat, lng) {
  if (!isUsableCoordinate(lat) || !isUsableCoordinate(lng)) return null;
  const pair = [Number(lat), Number(lng)];
  return isNullIsland(pair[0], pair[1]) ? null : pair;
}

/**
 * RiderHome — composes MapView + BottomSheet + ServiceHub into the main rider experience.
 *
 * Manages booking step transitions via RideContext:
 *   idle → ServiceHub (collapsed)
 *   location → LocationInput (full)
 *   rideType → RideTypeSelector (half)
 *   confirm → BookingConfirmation (half)
 *   tracking → RideTracker (half)
 */
function RiderHome() {
  const { t } = useTranslation();
  const { state, dispatch } = useRide();
  const [profile, setProfile] = useState(null);
  const [promoError, setPromoError] = useState(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [mapSelectionTarget, setMapSelectionTarget] = useState(null);
  const [mapFieldTarget, setMapFieldTarget] = useState(null);
  const [locationMessage, setLocationMessage] = useState('');
  const [showAddStopInput, setShowAddStopInput] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showSafety, setShowSafety] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  // Cancellation banner: single-shot, deduplicated per ride id (see hook).
  const {
    message: rideStatusMessage,
    notifyCancellation,
  } = useRideCancellationNotice();
  const [legalCompliant, setLegalCompliant] = useState(false);
  const [requiresResign, setRequiresResign] = useState(false);
  // Payment method selection for the booking confirmation screen.
  // Internal IDs match the backend payment types: cash | bankily | masrvi | seddad | card.
  const [paymentMethod, setPaymentMethod] = useState(() => readStoredPaymentMethod());
  const {
    termsChecked,
    privacyChecked,
    allAccepted: legalAccepted,
    setTermsChecked,
    setPrivacyChecked,
  } = useRiderLegalAcceptance();
  const savedIntentHandledRef = useRef(false);
  const addStopInputRef = useRef(null);
  const currentRideIdRef = useRef(null);
  // Coalesces concurrent active-ride refreshes (poll + WebSocket burst +
  // app-resume) so a cancellation cannot be fetched and processed repeatedly.
  const refreshInFlightRef = useRef(new Set());
  // Last map focus, retained after the trip state is cleared so the map does
  // not snap back / zoom out abruptly once the rider returns to the home sheet.
  const lastMapCenterRef = useRef(null);
  // Latest pickup selection: lets a pending geolocation fix detect (and discard
  // itself) when the rider picked a different pickup after tapping "Use current GPS".
  const pickupRef = useRef(null);

  const {
    city,
    pickup,
    destination,
    stops,
    rideType,
    fare,
    discountedFare,
    promoCode,
    routePath,
    routeInfo,
    currentRide,
    driverPosition,
    bookingStep,
    loading,
    error,
  } = state;

  const tripMonitoringEnabled = Boolean(
    currentRide?.id && ACTIVE_RIDE_STATUSES.has(currentRide.status)
  );
  const { openEvent: safetyEvent, respond: respondSafetyEvent } = useTripSafetyMonitor({
    rideId: currentRide?.id,
    enabled: tripMonitoringEnabled,
  });

  // ─── Default map center ────────────────────────────────────────────
  const defaultCenter = useMemo(() => {
    const defaultLocation = MARKET.defaultPickup;
    return defaultLocation?.position || [18.0735, -15.9582];
  }, []);

  // Remember where the map last focused so clearing a cancelled trip does not
  // snap the map back to the city default (reported as an abrupt zoom-out).
  useEffect(() => {
    if (pickup?.position) {
      lastMapCenterRef.current = pickup.position;
    } else if (driverPosition) {
      lastMapCenterRef.current = driverPosition;
    }
  }, [pickup, driverPosition]);

  useEffect(() => {
    pickupRef.current = pickup;
  }, [pickup]);

  const mapCenter = useMemo(() => {
    if (pickup) return pickup.position;
    if (lastMapCenterRef.current) return lastMapCenterRef.current;
    return defaultCenter;
  }, [pickup, defaultCenter]);

  // ─── Map markers ───────────────────────────────────────────────────
  const markers = useMemo(() => {
    const result = [];

    if (pickup) {
      result.push({
        id: 'pickup',
        position: pickup.position,
        type: 'pickup',
        label: pickup.label,
      });
    }

    if (destination) {
      result.push({
        id: 'destination',
        position: destination.position,
        type: 'destination',
        label: destination.label,
      });
    }

    stops.forEach((stop, index) => {
      if (stop) {
        result.push({
          id: `stop-${index}`,
          position: stop.position,
          type: 'stop',
          label: stop.label,
        });
      }
    });

    if (driverPosition) {
      result.push({
        id: 'driver',
        position: driverPosition,
        type: 'driver',
        label: t('riderHome.driver', 'Driver'),
        animate: true,
      });
    }

    return result;
  }, [pickup, destination, stops, driverPosition, t]);

  const fitBounds = markers.length >= 2;
  currentRideIdRef.current = currentRide?.id || null;

  const clearActiveRideTracking = useCallback((rideId = null) => {
    const resolvedRideId = rideId ?? currentRideIdRef.current;
    if (resolvedRideId) {
      wsService.leaveRideGroup(resolvedRideId);
    }
    currentRideIdRef.current = null;
    localStorage.removeItem('selectedRideId');
  }, []);

  /**
   * Processes a cancelled ride exactly once.
   *
   * Every cancellation source (cancel API response, WebSocket frame, poll,
   * resume refresh) funnels through here. `notifyCancellation` returns false for
   * a ride id that was already handled, so duplicate events neither re-show the
   * banner nor dispatch RIDE_CANCELLED again (which caused the flashing).
   */
  const applyRideCancellation = useCallback(
    (rideId = null) => {
      const resolvedRideId = rideId ?? currentRideIdRef.current ?? null;
      const firstProcessing = notifyCancellation(resolvedRideId);
      clearActiveRideTracking(resolvedRideId);
      if (firstProcessing) {
        dispatch({ type: 'RIDE_CANCELLED' });
      }
    },
    [clearActiveRideTracking, dispatch, notifyCancellation]
  );

  const refreshActiveRide = useCallback(
    async (rideId = null) => {
      const targetRideId = rideId ?? currentRideIdRef.current;
      const requestKey = String(targetRideId || 'active');
      // Coalesce overlapping refreshes (3s poll + WebSocket burst + resume)
      // instead of letting several responses race to process one cancellation.
      if (refreshInFlightRef.current.has(requestKey)) {
        return;
      }
      refreshInFlightRef.current.add(requestKey);
      try {
        let activeRide = null;

        if (targetRideId) {
          try {
            activeRide = await apiService.getRideById(targetRideId);
          } catch (detailError) {
            activeRide = await apiService.getActiveRide();
          }
        } else {
          activeRide = await apiService.getActiveRide();
        }

        if (!activeRide) {
          if (targetRideId || currentRideIdRef.current) {
            const endedId = targetRideId ?? currentRideIdRef.current;
            try {
              const endedRide = await apiService.getRideById(endedId);
              if (endedRide?.status === 'cancelled') {
                applyRideCancellation(endedId);
                return;
              }
              if (endedRide?.status === 'completed') {
                clearActiveRideTracking(endedId);
                dispatch({ type: 'RIDE_COMPLETED', payload: endedRide });
                return;
              }
              // Detail unavailable or without a recognised status: keep the last
              // known ride state (as the outer catch below does) rather than
              // dropping the rider out of an in-flight trip. Reading `.status` off
              // a null body previously threw a TypeError and cleared the ride.
              return;
            } catch (_) {
              clearActiveRideTracking(endedId);
              dispatch({ type: 'RESET_RIDE' });
            }
          }
          return;
        }

        // If the ride was cancelled or completed, dispatch the appropriate action
        // instead of putting the user back in tracking mode.
        if (activeRide.status === 'cancelled') {
          applyRideCancellation(activeRide.id);
          return;
        }
        if (activeRide.status === 'completed') {
          clearActiveRideTracking(activeRide.id);
          dispatch({ type: 'RIDE_COMPLETED', payload: activeRide });
          return;
        }

        if (!targetRideId || String(activeRide.id) === String(targetRideId)) {
          dispatch({ type: 'RIDE_ACCEPTED', payload: activeRide });
          const initialDriverPosition = getDriverPositionFromRide(activeRide);
          if (initialDriverPosition) {
            dispatch({ type: 'DRIVER_POSITION', payload: initialDriverPosition });
          }
        }
      } catch (err) {
        // Keep the last known ride state if refresh fails.
      } finally {
        refreshInFlightRef.current.delete(requestKey);
      }
    },
    [applyRideCancellation, clearActiveRideTracking, dispatch]
  );
  const trackingRoutePath = useMemo(() => {
    if (bookingStep !== 'tracking' || !currentRide || !driverPosition) {
      return [];
    }

    let target;
    if (currentRide.status === 'in_progress') {
      const nextStop = getNextPendingStop(currentRide.stops || []);
      target = nextStop
        ? getCoordinatePair(nextStop.latitude, nextStop.longitude)
        : getCoordinatePair(currentRide.destination_lat, currentRide.destination_lng) ||
          currentRide.destination?.position;
    } else {
      target =
        getCoordinatePair(currentRide.pickup_lat, currentRide.pickup_lng) ||
        currentRide.pickup?.position;
    }

    return Array.isArray(target) ? [driverPosition, target] : [];
  }, [bookingStep, currentRide, driverPosition]);
  const displayRoutePath = trackingRoutePath.length >= 2 ? trackingRoutePath : routePath;

  // ─── Fetch rider profile on mount ──────────────────────────────────
  useEffect(() => {
    async function fetchProfile() {
      try {
        const data = await apiService.getRiderProfile();
        setProfile(data);
      } catch (err) {
        // Non-critical: profile check will fail gracefully
      }
    }
    fetchProfile();
  }, []);

  useEffect(() => {
    if (!localStorage.getItem('access')) return undefined;
    fetchLegalStatus()
      .then((data) => {
        if (redirectIfLegalResignRequired(data, 'ride', '/rider-dashboard')) {
          return;
        }
        const ride = data?.ride || data?.rider;
        const compliant = Boolean(ride?.compliance_current);
        const resign = Boolean(ride?.requires_resign);
        setLegalCompliant(compliant);
        setRequiresResign(resign);
        if (compliant) {
          setTermsChecked(true);
          setPrivacyChecked(true);
        } else if (resign) {
          setTermsChecked(false);
          setPrivacyChecked(false);
        }
      })
      .catch(() => {});
    return undefined;
  }, [setTermsChecked, setPrivacyChecked]);

  // ─── WebSocket subscriptions for ride updates ──────────────────────
  useEffect(() => {
    const unsubRide = wsService.subscribeRideUpdates(async (data) => {
      const trackedRideId = currentRideIdRef.current;
      const messageRideId = data.ride_id ?? null;
      // A frame that names a different ride than the one on screen is stale
      // (late cancellation of the previous trip, group re-join replay, ...).
      const isTrackedRide =
        !trackedRideId ||
        !messageRideId ||
        String(messageRideId) === String(trackedRideId);

      if (data.status === 'completed' || data.type === 'ride_completed') {
        if (!isTrackedRide) return;
        dispatch({ type: 'RIDE_COMPLETED', payload: data });
        return;
      }

      if (data.status === 'cancelled' || data.type === 'ride_cancelled') {
        if (!isTrackedRide) return;
        // Single entry point: deduplicates the banner and the state reset.
        applyRideCancellation(messageRideId ?? trackedRideId);
        return;
      }

      if (!messageRideId) {
        return;
      }

      if (trackedRideId && String(messageRideId) !== String(trackedRideId)) {
        return;
      }

      const updatePayload = {};
      if (data.status) updatePayload.status = data.status;
      if (data.eta_minutes != null) updatePayload.eta_minutes = data.eta_minutes;
      if (Array.isArray(data.stops)) updatePayload.stops = data.stops;

      if (Object.keys(updatePayload).length > 0) {
        dispatch({
          type: 'RIDE_UPDATE',
          payload: updatePayload,
        });
      }

      await refreshActiveRide(messageRideId);
    });

    return unsubRide;
  }, [applyRideCancellation, dispatch, refreshActiveRide]);

  useEffect(() => {
    if (bookingStep !== 'tracking' || !currentRide?.id) {
      return undefined;
    }

    wsService.joinRideGroup(currentRide.id);

    return () => {
      wsService.leaveRideGroup(currentRide.id);
    };
  }, [bookingStep, currentRide?.id]);

  // Poll ride details while tracking so status changes are not missed.
  useEffect(() => {
    if (bookingStep !== 'tracking' || !currentRide?.id) {
      return undefined;
    }

    if (!ACTIVE_RIDE_STATUSES.has(currentRide.status)) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      refreshActiveRide(currentRide.id);
    }, 3000);

    return () => window.clearInterval(intervalId);
  }, [bookingStep, currentRide?.id, currentRide?.status, refreshActiveRide]);

  // Subscribe to driver position when ride is active
  useEffect(() => {
    if (!currentRide?.id) return;

    const unsubPos = wsService.subscribeDriverPosition(
      currentRide.id,
      (pos) => {
        dispatch({ type: 'DRIVER_POSITION', payload: pos });
      }
    );

    return unsubPos;
  }, [currentRide?.id, dispatch]);

  // ─── Check for active ride on mount ────────────────────────────────
  useEffect(() => {
    refreshActiveRide();
  }, [refreshActiveRide]);

  // Refresh active ride when app returns to foreground.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshActiveRide();
      }
    };

    document.addEventListener('visibilitychange', onVisible);

    let appListener;
    const capacitorApp = window.Capacitor?.Plugins?.App;
    if (capacitorApp?.addListener) {
      capacitorApp
        .addListener('appStateChange', ({ isActive }) => {
          if (isActive) refreshActiveRide();
        })
        .then((listener) => {
          appListener = listener;
        })
        .catch(() => {});
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      appListener?.remove?.();
    };
  }, [refreshActiveRide]);

  // ─── Fetch route when pickup and destination are set ───────────────
  useEffect(() => {
    if (!pickup || !destination) return;

    async function fetchRoute() {
      const waypoints = [
        pickup.position,
        ...stops.filter((stop) => stop?.position).map((stop) => stop.position),
        destination.position,
      ];

      const route = await routeService.getRoute(waypoints);
      if (route) {
        dispatch({ type: 'SET_ROUTE', payload: route });
        // Calculate fare based on route distance
        const calculatedFare = calculateFare(rideType, route.distanceKm);
        dispatch({
          type: 'SET_FARE',
          payload: { fare: calculatedFare, discountedFare: undefined },
        });
      }
    }

    fetchRoute();
  }, [pickup, destination, stops, rideType, dispatch]);

  // ─── Bottom sheet state management ─────────────────────────────────
  // The shared BottomSheet is a controlled component: a swipe only calls
  // onStateChange(next) and lets the parent decide. We keep a Rider-local
  // manual override so an upward/downward swipe on the idle Home sheet is
  // honored, while booking-step-driven states still win during an active
  // booking. (Delivery wires the same component with its own useState.)
  const [manualSheetState, setManualSheetState] = useState(null);

  const handleSheetStateChange = useCallback(
    (newState) => {
      // Collapsing the location step back to idle (existing behavior).
      if (newState === 'collapsed' && bookingStep === 'location' && !pickup && !destination) {
        dispatch({ type: 'SET_BOOKING_STEP', payload: 'idle' });
        setManualSheetState(null);
        return;
      }

      // On the idle Home screen, honor manual swipe gestures. Swiping up
      // (collapsed → half → full) opens the booking flow, matching a tap on
      // the destination field; swiping down keeps the sheet collapsed.
      // A swipe never selects a destination or submits a ride on its own.
      if (bookingStep === 'idle') {
        if (newState === 'half' || newState === 'full') {
          setManualSheetState(null);
          dispatch({ type: 'SET_BOOKING_STEP', payload: 'location' });
        } else {
          setManualSheetState('collapsed');
        }
      }
    },
    [bookingStep, dispatch, destination, pickup]
  );

  // Step-driven states always win: clear any manual override whenever the
  // booking step changes so an active booking isn't stuck on a stale swipe.
  useEffect(() => {
    setManualSheetState(null);
  }, [bookingStep]);

  // Derive bottom sheet state from booking step
  const derivedSheetState = useMemo(() => {
    switch (bookingStep) {
      case 'idle':
        return 'collapsed';
      case 'location':
        return 'full';
      case 'rideType':
        return 'half';
      case 'confirm':
      case 'searching':
        return 'full';
      case 'tracking':
        return 'half';
      case 'completed':
        return 'full';
      default:
        return 'collapsed';
    }
  }, [bookingStep]);

  // Effective state: a manual swipe override takes precedence while idle;
  // otherwise follow the booking-step-derived state.
  const effectiveSheetState = manualSheetState ?? derivedSheetState;

  // ─── Navigation handler for ServiceHub ─────────────────────────────
  const handleNavigate = useCallback((path) => {
    window.location.href = path;
  }, []);

  const handleLogout = useCallback(async () => {
    resetAuthRedirectFlag();
    resetWsConnection();
    // Clear all session data from localStorage
    [
      "access",
      "refresh",
      "user",
      "selectedRideId",
      "needs_payment_setup",
      "needs_vehicle_setup",
      "sx_login_redirect",
      "yala_next_place",
    ].forEach((key) => localStorage.removeItem(key));
    // Clear secure storage tokens (fire-and-forget for native apps)
    import('../../native/storage').then(({ removeToken }) => {
      removeToken("access").catch(() => {});
      removeToken("refresh").catch(() => {});
    }).catch(() => {});

    window.location.replace(`/login?logout=${Date.now()}`);
  }, []);

  // ─── Booking flow handlers ─────────────────────────────────────────
  const handleDestinationFocus = useCallback(() => {
    dispatch({ type: 'SET_BOOKING_STEP', payload: 'location' });
  }, [dispatch]);

  const handleLocationFieldFocus = useCallback((target) => {
    setMapFieldTarget(target);
  }, []);

  const handleBookRideFromMenu = useCallback(() => {
    handleDestinationFocus();
  }, [handleDestinationFocus]);

  const riderInitial = (profile?.first_name || 'R').slice(0, 1).toUpperCase();

  const savedPlaces = useMemo(
    () => [
      { key: 'home', label: 'Home', position: [18.0735, -15.9582] },
      { key: 'work', label: 'Work', position: [18.1002, -15.9631] },
      { key: 'favorite', label: 'Favorite', position: [18.1194, -16.0019] },
      { key: 'recent', label: 'Recent', position: [18.0896, -15.9754] },
    ],
    []
  );

  // Apply saved place intent from SavedPlaces page once per mount.
  useEffect(() => {
    if (savedIntentHandledRef.current) return;
    savedIntentHandledRef.current = true;

    const rawIntent = localStorage.getItem('yala_next_place');
    if (!rawIntent) return;

    try {
      const place = JSON.parse(rawIntent);
      const target = place?.target === 'pickup' ? 'pickup' : 'destination';
      const fallbackLabel = target === 'pickup' ? 'Saved pickup' : 'Saved destination';
      const resolvedPosition = Array.isArray(place?.position)
        ? place.position
        : null;

      if (!resolvedPosition || resolvedPosition.length < 2) {
        localStorage.removeItem('yala_next_place');
        return;
      }

      const selectedLocation = {
        label: place?.location || place?.label || fallbackLabel,
        position: resolvedPosition,
        city: place?.city || city,
      };

      if (target === 'pickup') {
        pickupRef.current = selectedLocation;
        dispatch({ type: 'SET_PICKUP', payload: selectedLocation });
        dispatch({ type: 'SET_BOOKING_STEP', payload: 'location' });
      } else {
        dispatch({ type: 'SET_DESTINATION', payload: selectedLocation });
        dispatch({ type: 'SET_BOOKING_STEP', payload: 'location' });
      }
    } catch (error) {
      // Ignore malformed saved place payloads.
    } finally {
      localStorage.removeItem('yala_next_place');
    }
  }, [city, destination, dispatch, pickup]);

  const useCurrentLocation = useCallback(() => {
    setLocationMessage(t('riderHome.searchingLocation', 'Finding your current location...'));
    if (!navigator.geolocation) {
      setLocationMessage(t('riderHome.locationUnsupported', 'Current location is not supported on this device.'));
      return;
    }

    const pickupAtRequest = pickupRef.current;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // A manual pickup chosen while this fix was pending wins — never
        // overwrite a rider's deliberate selection with a stale GPS result.
        if (pickupRef.current !== pickupAtRequest) {
          setLocationMessage('Keeping your selected pickup.');
          return;
        }
        const gpsPosition = [coords.latitude, coords.longitude];
        // Never let the device position become a pickup outside the service
        // area — a rider abroad keeps their manual choice instead.
        if (!isPointInServiceArea(gpsPosition)) {
          setLocationMessage(
            t(
              'riderHome.outsideServiceArea',
              'Yala currently operates in Mauritania. Please select a pickup inside a supported city.'
            )
          );
          return;
        }
        pickupRef.current = {
          label: t('riderHome.currentLocation', 'Current location'),
          position: gpsPosition,
          city,
        };
        dispatch({
          type: 'SET_PICKUP',
          payload: pickupRef.current,
        });
        setLocationMessage(t('riderHome.locationSelected', 'Current location selected.'));
        if (hasValidLocation(destination)) {
          dispatch({ type: 'SET_BOOKING_STEP', payload: 'confirm' });
        }
      },
      () => setLocationMessage(t('riderHome.locationDenied', 'Location permission is needed to use your current position.')),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [city, destination, dispatch, t]);

  const startMapSelection = useCallback(
    (target) => {
      setMapSelectionTarget(target);
      const message =
        target?.type === 'pickup'
          ? t('riderHome.tapMapPickup', 'Tap the map to select your pickup.')
          : target?.type === 'destination'
          ? t('riderHome.tapMapDestination', 'Tap the map to select your destination.')
          : t('riderHome.tapMapStop', 'Tap the map to select your stop.');
      setLocationMessage(message);
      dispatch({ type: 'SET_BOOKING_STEP', payload: 'location' });
    },
    [dispatch, t]
  );

  const handlePickupSelect = useCallback(
    (location) => {
      if (
        hasValidLocation(location) &&
        !isPointInServiceArea(location.position)
      ) {
        setLocationMessage(
          t(
            'riderHome.outsideServiceArea',
            'Yala currently operates in Mauritania. Please select a pickup inside a supported city.'
          )
        );
        return;
      }
      // Update the ref synchronously so a pending GPS fix sees the manual
      // choice immediately (before the reducer re-render lands).
      pickupRef.current = location;
      dispatch({ type: 'SET_PICKUP', payload: location });
      if (hasValidLocation(location) && hasValidLocation(destination)) {
        dispatch({ type: 'SET_BOOKING_STEP', payload: 'confirm' });
      }
    },
    [dispatch, destination, t]
  );

  const handleDestinationSelect = useCallback(
    (location) => {
      dispatch({ type: 'SET_DESTINATION', payload: location });
      if (hasValidLocation(location) && hasValidLocation(pickup)) {
        dispatch({ type: 'SET_BOOKING_STEP', payload: 'confirm' });
      }
    },
    [dispatch, pickup]
  );

  const handleEditRoute = useCallback(() => {
    dispatch({ type: 'SET_BOOKING_STEP', payload: 'location' });
  }, [dispatch]);

  const handleFocusAddStop = useCallback(() => {
    setShowAddStopInput(true);
    dispatch({ type: 'SET_BOOKING_STEP', payload: 'location' });
    window.setTimeout(() => {
      addStopInputRef.current?.focus();
    }, 150);
  }, [dispatch]);

  const handleAddStop = useCallback(
    (location) => {
      if (!location || stops.length >= MAX_STOPS) return;
      dispatch({ type: 'ADD_STOP', payload: location });
    },
    [dispatch, stops.length]
  );

  const handleUpdateStop = useCallback(
    (index, location) => {
      dispatch({
        type: 'UPDATE_STOP',
        payload: { index, stop: location },
      });
    },
    [dispatch]
  );

  const handleRemoveStop = useCallback(
    (index) => {
      dispatch({ type: 'REMOVE_STOP', payload: index });
    },
    [dispatch]
  );

  const handleSavedDestination = useCallback(
    (location) => {
      dispatch({ type: 'SET_DESTINATION', payload: location });
      dispatch({ type: 'SET_BOOKING_STEP', payload: 'location' });
    },
    [dispatch]
  );

  const handleMapClick = useCallback(
    (position) => {
      if (!mapSelectionTarget) return;

      const location = {
        label:
          mapSelectionTarget?.type === 'pickup'
            ? t('riderHome.mapSelectedPickup', 'Pickup selected on map')
            : mapSelectionTarget?.type === 'destination'
            ? t('riderHome.mapSelectedDestination', 'Destination selected on map')
            : t('riderHome.mapSelectedStop', 'Stop selected on map'),
        position,
        city,
      };

      if (mapSelectionTarget?.type === 'pickup') {
        handlePickupSelect(location);
      } else if (mapSelectionTarget?.type === 'destination') {
        handleDestinationSelect(location);
      } else if (mapSelectionTarget?.type === 'new-stop') {
        handleAddStop(location);
      } else if (mapSelectionTarget?.type === 'stop' && Number.isInteger(mapSelectionTarget.index)) {
        handleUpdateStop(mapSelectionTarget.index, location);
      }
      setMapSelectionTarget(null);
      setLocationMessage('');
    },
    [city, handleAddStop, handleDestinationSelect, handlePickupSelect, handleUpdateStop, mapSelectionTarget, t]
  );

  // Contextual map-selection target: the last-focused location field,
  // falling back to the first unset primary field.
  const mapSelectDescriptor = useMemo(() => {
    const stale = mapFieldTarget?.type === 'stop' && !stops[mapFieldTarget.index];
    if (mapFieldTarget && !stale) return mapFieldTarget;
    return pickup ? { type: 'destination' } : { type: 'pickup' };
  }, [mapFieldTarget, pickup, stops]);

  // Auto-suggest the pickup via GPS when entering the location step —
  // only when the customer has already granted location permission,
  // so this never triggers a permission prompt.
  const autoSuggestPickupRef = useRef(false);
  useEffect(() => {
    if (bookingStep !== 'location' || pickup || autoSuggestPickupRef.current) return;
    if (!navigator.geolocation || !navigator.permissions?.query) return;

    autoSuggestPickupRef.current = true;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((result) => {
        if (result.state !== 'granted') return;
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            dispatch({
              type: 'SET_PICKUP',
              payload: {
                label: t('riderHome.currentLocation', 'Current location'),
                position: [coords.latitude, coords.longitude],
                city,
              },
            });
          },
          () => {},
          { enableHighAccuracy: true, timeout: 10000 }
        );
      })
      .catch(() => {});
  }, [bookingStep, pickup, city, dispatch, t]);

  const handleRideTypeSelect = useCallback(
    (type) => {
      dispatch({ type: 'SET_RIDE_TYPE', payload: type });
      if (routeInfo?.distanceKm) {
        dispatch({
          type: 'SET_FARE',
          payload: {
            fare: calculateFare(type, routeInfo.distanceKm),
            discountedFare: undefined,
          },
        });
      }
    },
    [dispatch, routeInfo]
  );

  const handlePaymentMethodChange = useCallback((methodId) => {
    if (!methodId) return;
    setPaymentMethod(methodId);
    // Persist the rider's choice so it is the default next time.
    storePaymentMethod(methodId);
  }, []);

  const handleConfirmBooking = useCallback(async () => {
    if (!pickup || !destination) return;
    if (!hasValidLocation(pickup) || !hasValidLocation(destination)) {
      dispatch({
        type: 'SET_ERROR',
        payload: t(
          'riderHome.invalidLocations',
          'Set a valid pickup and destination before confirming your ride.',
        ),
      });
      return;
    }
    // Geographic service rules: never submit an out-of-area booking — device
    // GPS abroad must not be able to become a ride's pickup or destination.
    if (
      !isPointInServiceArea(pickup.position) ||
      !isPointInServiceArea(destination.position) ||
      stops.some((s) => s?.position && !isPointInServiceArea(s.position))
    ) {
      dispatch({
        type: 'SET_ERROR',
        payload: t(
          'riderHome.outsideServiceArea',
          'Yala currently operates in Mauritania. Please select a pickup inside a supported city.'
        ),
      });
      return;
    }
    if (!legalCompliant && !legalAccepted) return;

    dispatch({ type: 'REQUEST_RIDE' });

    try {
      if (!legalCompliant && legalAccepted) {
        await acceptRideLegal({
          device_info: (navigator.userAgent || '').slice(0, 500),
        });
        setLegalCompliant(true);
        setRequiresResign(false);
      }

      const billingSource = localStorage.getItem("yala_billing_source") || "personal";
      const payload = buildRideRequest({
        pickup,
        destination,
        stops,
        rideType,
        routeInfo,
        fare: discountedFare || fare,
        promoCode,
        billingSource: billingSource === "corporate" ? "corporate" : "personal",
        rideTermsAccepted: legalCompliant || termsChecked,
        privacyAccepted: legalCompliant || privacyChecked,
      });

      if (!payload) {
        throw new Error(
          t(
            'riderHome.invalidLocations',
            'Set a valid pickup and destination before confirming your ride.',
          ),
        );
      }

      const response = await apiService.requestRide(payload);
      dispatch({ type: 'RIDE_ACCEPTED', payload: response });
      const initialDriverPosition = getDriverPositionFromRide(response);
      if (initialDriverPosition) {
        dispatch({ type: 'DRIVER_POSITION', payload: initialDriverPosition });
      }
    } catch (err) {
      dispatch({ type: 'SET_ERROR', payload: err.message || t('riderHome.requestFailed', 'Ride request failed. Please try again.') });
    }
  }, [pickup, destination, stops, rideType, routeInfo, fare, discountedFare, promoCode, dispatch, t, legalCompliant, legalAccepted, termsChecked, privacyChecked]);

  const handlePromoApply = useCallback(
    async (code) => {
      setPromoLoading(true);
      setPromoError(null);

      try {
        const result = await apiService.validatePromo(code, fare);
        if (result.valid) {
          dispatch({ type: 'SET_PROMO', payload: code });
          const discount = result.discount_percent
            ? fare * (1 - result.discount_percent / 100)
            : fare - (result.discount_amount || 0);
          dispatch({
            type: 'SET_FARE',
            payload: { fare, discountedFare: Math.max(0, discount) },
          });
        } else {
          setPromoError(result.message || t('riderHome.invalidPromo', 'Invalid promo code'));
        }
      } catch (err) {
        setPromoError(err.message || t('riderHome.promoFailed', 'Could not validate promo code'));
      } finally {
        setPromoLoading(false);
      }
    },
    [fare, dispatch, t]
  );

  const handleCancelSuccess = useCallback(
    (result) => {
      // The cancel API response may not echo the ride id, so prefer the id the
      // screen is currently tracking.
      const cancelledRideId =
        currentRideIdRef.current ?? result?.ride_id ?? result?.id ?? null;
      applyRideCancellation(cancelledRideId);
    },
    [applyRideCancellation]
  );

  const handleAddStopToActiveRide = useCallback(
    async (location) => {
      if (!currentRide?.id || !location?.position) return;

      const existingStops = Array.isArray(currentRide.stops) ? currentRide.stops : [];
      if (existingStops.length >= MAX_STOPS) {
        throw new Error(`You can add up to ${MAX_STOPS} stops.`);
      }

      const newStop = await apiService.addRideStop(currentRide.id, {
        location_name: location.label || location.address || `Stop ${existingStops.length + 1}`,
        latitude: location.position[0],
        longitude: location.position[1],
      });

      const updatedStops = [...existingStops, newStop].sort(
        (left, right) => Number(left.stop_order || 0) - Number(right.stop_order || 0)
      );

      dispatch({
        type: 'RIDE_UPDATE',
        payload: { stops: updatedStops },
      });
    },
    [currentRide, dispatch]
  );

  const handleChat = useCallback(() => {
    setShowChat(true);
  }, []);

  const handleShareTrip = useCallback(() => {
    setShowSafety(true);
  }, []);

  const handleSOS = useCallback(() => {
    setShowSafety(true);
  }, []);

  const handlePayRate = useCallback(() => {
    if (!currentRide?.id) return;
    localStorage.setItem('selectedRideId', String(currentRide.id));
    window.location.href = '/rider-payments';
  }, [currentRide?.id]);

  useEffect(() => {
    if (currentRide?.status !== 'completed' || !currentRide.id) return;
    localStorage.setItem('selectedRideId', String(currentRide.id));
  }, [currentRide?.id, currentRide?.status]);

  // ─── Render bottom sheet content based on booking step ─────────────
  const renderBottomSheetContent = () => {
    switch (bookingStep) {
      case 'idle':
        return (
          <div className="rider-home__idle rider-home__idle--lyft">
            <h1 className="rider-home__idle-greeting">Hi, {profile?.first_name || 'there'} 👋</h1>
            <p className="rider-home__idle-subtitle">Where are you going?</p>
            <button className="rider-home__lyft-search-card" type="button" onClick={handleDestinationFocus}>
              <span aria-hidden="true">⌕</span>
              <strong>Search destination</strong>
            </button>
            <div className="rider-home__shortcuts">
              <button type="button" className="rider-home__shortcut" onClick={() => handleNavigate('/saved-places')}>
                <span className="rider-home__shortcut-icon" aria-hidden="true">⌂</span>
                Saved
              </button>
              <button type="button" className="rider-home__shortcut" onClick={() => handleNavigate('/rider-history')}>
                <span className="rider-home__shortcut-icon" aria-hidden="true">🕐</span>
                Trips
              </button>
              <button type="button" className="rider-home__shortcut" onClick={() => handleNavigate('/rider-profile')}>
                <span className="rider-home__shortcut-icon" aria-hidden="true">👤</span>
                Profile
              </button>
            </div>
            <ServiceHub onNavigate={handleNavigate} />
            <div className="rider-home__saved">
              <div>
                <span>Saved places</span>
                <button type="button" onClick={() => handleNavigate('/saved-places')}>See all</button>
              </div>
              <div className="rider-home__saved-grid">
                {savedPlaces.slice(0, 2).map((place) => (
                  <button key={place.key} type="button" onClick={() => handleSavedDestination(place)}>
                    <span aria-hidden="true">{place.key === 'home' ? '⌂' : '▣'}</span>
                    {place.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        );

      case 'location':
        return (
          <div className="rider-home__location-content">
            <div className="rider-home__location-scroll">
              <div className="rider-home__booking-heading">
                <button className="yala-btn-secondary" type="button" onClick={() => dispatch({ type: 'SET_BOOKING_STEP', payload: 'idle' })}>
                  {t('riderHome.back', 'Back')}
                </button>
                <div>
                  <span>{t('riderHome.setRoute', 'Set your route')}</span>
                </div>
              </div>
              <div className="location-stack">
                <LocationInput
                  label={t('riderHome.whereAreYou', 'Where are you?')}
                  placeholder={t('riderHome.searchPickup', 'Search pickup location...')}
                  value={pickup?.label || ''}
                  city={city}
                  onSelect={handlePickupSelect}
                  onFocus={() => handleLocationFieldFocus({ type: 'pickup' })}
                  variant="pickup"
                />
                <LocationInput
                  label={t('riderHome.whereAreYouGoing', 'Where are you going?')}
                  placeholder={t('riderHome.searchDestination', 'Search destination location...')}
                  value={destination?.label || ''}
                  city={city}
                  onSelect={handleDestinationSelect}
                  onFocus={() => {
                    handleDestinationFocus();
                    handleLocationFieldFocus({ type: 'destination' });
                  }}
                  variant="destination"
                />
                <div className="location-stack__add-row">
                  <button
                    type="button"
                    className="rider-home__add-stop-btn"
                    onClick={handleFocusAddStop}
                    disabled={stops.length >= MAX_STOPS}
                  >
                    + {t('riderHome.addStops', 'Add stops')} ({stops.length}/{MAX_STOPS})
                  </button>
                  {(showAddStopInput || stops.length > 0) && (
                    <div className="location-stack__stops">
                      {stops.map((stop, index) => (
                        <div key={`stop-input-${index}`} className="location-stack__stop-row">
                          <LocationInput
                            label={`${t('riderHome.stop', 'Stop')} ${index + 1}`}
                            placeholder={t('riderHome.searchStop', 'Search stop location...')}
                            value={stop?.label || ''}
                            city={city}
                            onSelect={(location) => handleUpdateStop(index, location)}
                            onFocus={() => handleLocationFieldFocus({ type: 'stop', index })}
                            variant="stop"
                          />
                          <button
                            type="button"
                            className="location-stack__remove-stop"
                            onClick={() => handleRemoveStop(index)}
                            aria-label={t('riderHome.removeStop', 'Remove stop {{n}}', { n: index + 1 })}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      {stops.length < MAX_STOPS && (
                        <LocationInput
                          label={`${t('riderHome.stop', 'Stop')} ${stops.length + 1}`}
                          placeholder={t('riderHome.searchStop', 'Search stop location...')}
                          value=""
                          city={city}
                          onSelect={(location) => {
                            handleAddStop(location);
                            setShowAddStopInput(false);
                          }}
                          onFocus={() => handleLocationFieldFocus({ type: 'new-stop' })}
                          variant="stop"
                          inputRef={addStopInputRef}
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="rider-home__location-actions">
                <button type="button" onClick={useCurrentLocation}>
                  {t('riderHome.useMyLocation', 'Use my location')}
                </button>
                <button type="button" onClick={() => startMapSelection(mapSelectDescriptor)}>
                  {t('riderHome.selectOnMap', 'Select on map')}
                </button>
              </div>
              {locationMessage && <p className="rider-home__location-message">{locationMessage}</p>}
            </div>
            {pickup && destination && (
              <div className="rider-home__location-footer">
                <button
                  type="button"
                  className="yala-btn-primary"
                  disabled={!hasValidLocation(pickup) || !hasValidLocation(destination)}
                  onClick={() => dispatch({ type: 'SET_BOOKING_STEP', payload: 'confirm' })}
                >
                  {t('riderHome.continue', 'Continue')}
                </button>
              </div>
            )}
          </div>
        );

      case 'rideType':
        return (
          <div className="rider-home__ride-type-content">
            <RouteSummary
              pickup={pickup}
              destination={destination}
              stops={stops}
              onEdit={handleEditRoute}
              onAddStop={handleFocusAddStop}
              canAddStop={stops.length < MAX_STOPS}
            />
            <h2 className="rider-home__section-title">
              {t('riderHome.chooseRide', 'Choose a ride')}
            </h2>
            <RideTypeSelector
              distance={routeInfo?.distanceKm || 1}
              etaMinutes={routeInfo?.etaMinutes}
              selectedType={rideType}
              onSelect={handleRideTypeSelect}
            />
            {/* Confirm Ride button directly on ride type screen */}
            <button
              type="button"
              className="yala-btn-primary"
              onClick={() => dispatch({ type: 'SET_BOOKING_STEP', payload: 'confirm' })}
            >
              {t('riderHome.confirmRide', `Confirm ${RIDE_TYPE_LABELS[rideType] || 'Regular'} — ${Math.round(fare || 0)} MRU`)}
            </button>
          </div>
        );

      case 'confirm':
      case 'searching':
        return (
          <BookingConfirmation
            pickup={pickup}
            destination={destination}
            stops={stops}
            rideType={rideType}
            fare={fare}
            discountedFare={discountedFare}
            promoCode={promoCode}
            onConfirm={handleConfirmBooking}
            onPromoApply={handlePromoApply}
            onRideTypeChange={handleRideTypeSelect}
            loading={loading}
            error={error}
            profile={profile}
            routeInfo={routeInfo}
            promoError={promoError}
            promoLoading={promoLoading}
            paymentMethod={paymentMethod}
            onPaymentMethodChange={handlePaymentMethodChange}
            legalCompliant={legalCompliant && !requiresResign}
            termsChecked={termsChecked}
            privacyChecked={privacyChecked}
            onTermsChange={setTermsChecked}
            onPrivacyChange={setPrivacyChecked}
          />
        );

      case 'tracking':
        return currentRide ? (
          <RideTracker
            ride={currentRide}
            driverPosition={driverPosition}
            city={city}
            onAddStop={handleAddStopToActiveRide}
            onChat={handleChat}
            onShare={handleShareTrip}
            onSOS={handleSOS}
            onPayRate={handlePayRate}
            onCancelSuccess={handleCancelSuccess}
          />
        ) : null;

      case 'completed':
        return currentRide ? (
          <PostRidePayRate
            ride={currentRide}
            onDone={() => dispatch({ type: 'RESET_RIDE' })}
          />
        ) : null;

      default:
        return null;
    }
  };

  return (
    <div className="rider-home">
      {requiresResign ? (
        <div
          className="rider-home__legal-banner"
          role="alert"
          style={{
            position: 'fixed',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1200,
            maxWidth: 'min(92vw, 520px)',
            padding: '12px 16px',
            borderRadius: 12,
            background: '#7f1d1d',
            color: '#fff',
            fontWeight: 700,
            boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
          }}
        >
          Updated Yala Ride terms require your acceptance before you can request a ride.
        </div>
      ) : null}
      {rideStatusMessage ? (
        <div
          className="rider-home__status-toast"
          role="status"
          aria-live="polite"
          data-testid="rider-status-toast"
        >
          {rideStatusMessage}
        </div>
      ) : null}
      {/* Map background — always visible */}
      <div className="rider-home__map">
        <MapView
          center={mapCenter}
          zoom={13}
          markers={markers}
          routePath={displayRoutePath}
          fitBounds={fitBounds}
          onMapClick={handleMapClick}
        />
      </div>

      {bookingStep === 'idle' && (
        <>
          <header className="rider-home__top-bar">
            <button className="rider-home__menu-btn" type="button" onClick={() => setShowMenu(true)} aria-label="Open rider menu">
              <span className="rider-home__menu-icon" aria-hidden="true" />
            </button>
            <button className="rider-home__avatar-btn" type="button" onClick={() => handleNavigate('/rider-profile')} aria-label="Open rider profile">
              {riderInitial}
            </button>
          </header>
          <button className="rider-home__floating-search" type="button" onClick={handleDestinationFocus}>
            <span aria-hidden="true">⌕</span>
            <strong>{t('riderHome.whereTo', 'Where to?')}</strong>
          </button>
          <div className="rider-home__map-caption">
            <strong>{t('riderHome.youAreHere', 'You are here')}</strong>
            <span>{pickup?.label || city}</span>
          </div>
        </>
      )}

      <div className="rider-home__panel">
        <BottomSheet
          state={effectiveSheetState}
          onStateChange={handleSheetStateChange}
          contentClassName={bookingStep === 'idle' ? 'bottom-sheet__content--idle' : ''}
        >
          {renderBottomSheetContent()}
        </BottomSheet>
      </div>

      {showChat && currentRide?.id && (
        <RideChat rideId={currentRide.id} onClose={() => setShowChat(false)} />
      )}

      {showSafety && createPortal(
        <div className="rider-home__safety-overlay">
          <SafetyEmergencyPanel
            role="rider"
            currentRide={currentRide}
            onClose={() => setShowSafety(false)}
          />
        </div>,
        document.body
      )}

      <TripSafetyPrompt
        event={safetyEvent}
        onSafe={() => respondSafetyEvent(true)}
        onNeedHelp={() => {
          respondSafetyEvent(false, "User requested help from safety prompt");
          setShowSafety(true);
        }}
      />

      <RiderHamburgerMenu
        isOpen={showMenu}
        onClose={() => setShowMenu(false)}
        riderProfile={profile || {}}
        onNavigate={handleNavigate}
        onBookRide={handleBookRideFromMenu}
        onLogout={handleLogout}
      />
    </div>
  );
}

export default RiderHome;
