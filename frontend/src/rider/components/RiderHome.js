import React, { useEffect, useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useRide } from '../context/RideContext';
import MapView from './MapView';
import BottomSheet from './BottomSheet';
import ServiceHub from './ServiceHub';
import LocationInput from './LocationInput';
import GeoAddressFields from '../../geo/GeoAddressFields';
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
import { MARKET } from '../../marketConfig';
import RouteTimeline, { buildBookingRoutePoints } from '../../components/RouteTimeline';
import { getNextPendingStop } from '../../driver/components/MultiStopProgress';
import { setYalaTransactionActive } from '../../native/appUpdate';
import './RiderHome.css';
import { tr } from "../../i18nText";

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
  const routePoints = buildBookingRoutePoints({ pickup, stops, destination });

  return (
    <div className="rider-home__route-summary">
      <div className="rider-home__route-summary-header">
        <span>{tr("ui.your_route", "Your route")}</span>
        <button type="button" className="rider-home__route-edit" onClick={onEdit}>{tr("broadcast.edit", "Edit")}</button>
      </div>
      <RouteTimeline points={routePoints} compact />
      {canAddStop && onAddStop && (
        <button type="button" className="rider-home__add-stop-btn" onClick={onAddStop}>
          + Add stop
        </button>
      )}
    </div>
  );
}

function getDriverPositionFromRide(ride) {
  const lat = Number(ride?.driver_current_lat);
  const lng = Number(ride?.driver_current_lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
}

function getCoordinatePair(lat, lng) {
  const parsedLat = Number(lat);
  const parsedLng = Number(lng);
  return Number.isFinite(parsedLat) && Number.isFinite(parsedLng)
    ? [parsedLat, parsedLng]
    : null;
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
  const [locationMessage, setLocationMessage] = useState('');
  const [showAddStopInput, setShowAddStopInput] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showSafety, setShowSafety] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [rideStatusMessage, setRideStatusMessage] = useState('');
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

  // Suppress store-update prompts while the rider is booking or on a trip.
  useEffect(() => {
    const inBookingFlow = bookingStep !== 'idle';
    const inRide = Boolean(
      currentRide?.id && ACTIVE_RIDE_STATUSES.has(currentRide.status)
    );
    setYalaTransactionActive('rider-booking-or-ride', inBookingFlow || inRide);
    return () => setYalaTransactionActive('rider-booking-or-ride', false);
  }, [bookingStep, currentRide]);
  const { openEvent: safetyEvent, respond: respondSafetyEvent } = useTripSafetyMonitor({
    rideId: currentRide?.id,
    enabled: tripMonitoringEnabled,
  });

  // ─── Default map center ────────────────────────────────────────────
  const defaultCenter = useMemo(() => {
    const defaultLocation = MARKET.defaultPickup;
    return defaultLocation?.position || [18.0735, -15.9582];
  }, []);

  const mapCenter = useMemo(() => {
    if (hasValidLocation(pickup)) return pickup.position;
    return defaultCenter;
  }, [pickup, defaultCenter]);

  // ─── Map markers ───────────────────────────────────────────────────
  const markers = useMemo(() => {
    const result = [];

    if (hasValidLocation(pickup)) {
      result.push({
        id: 'pickup',
        position: pickup.position,
        type: 'pickup',
        label: pickup.label,
      });
    }

    if (hasValidLocation(destination)) {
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

  const notifyRideCancelled = useCallback(() => {
    setRideStatusMessage('Ride cancelled');
    window.setTimeout(() => {
      setRideStatusMessage((current) => (current === 'Ride cancelled' ? '' : current));
    }, 5000);
  }, []);

  const refreshActiveRide = useCallback(
    async (rideId = null) => {
      try {
        const targetRideId = rideId ?? currentRideIdRef.current;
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
                clearActiveRideTracking(endedId);
                notifyRideCancelled();
                dispatch({ type: 'RIDE_CANCELLED' });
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
          clearActiveRideTracking(activeRide.id);
          notifyRideCancelled();
          dispatch({ type: 'RIDE_CANCELLED' });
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
      }
    },
    [clearActiveRideTracking, dispatch, notifyRideCancelled]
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
      if (data.status === 'completed') {
        dispatch({ type: 'RIDE_COMPLETED', payload: data });
        return;
      }

      if (data.status === 'cancelled') {
        clearActiveRideTracking(data.ride_id);
        notifyRideCancelled();
        dispatch({ type: 'RIDE_CANCELLED' });
        return;
      }

      if (!data.ride_id) {
        return;
      }

      const trackingRideId = currentRideIdRef.current;
      if (trackingRideId && String(data.ride_id) !== String(trackingRideId)) {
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

      await refreshActiveRide(data.ride_id);
    });

    return unsubRide;
  }, [clearActiveRideTracking, dispatch, notifyRideCancelled, refreshActiveRide]);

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

  const handleBookRideFromMenu = useCallback(() => {
    handleDestinationFocus();
  }, [handleDestinationFocus]);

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

  const locateCurrentPosition = useCallback(() => {
    setLocationMessage(t('riderHome.gpsFinding', 'Finding your current location...'));
    if (!navigator.geolocation) {
      setLocationMessage(t('riderHome.gpsUnsupported', 'Current location is not supported on this device.'));
      return;
    }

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
        setLocationMessage(t('riderHome.gpsSelected', 'Current location selected.'));
        if (hasValidLocation(destination)) {
          dispatch({ type: 'SET_BOOKING_STEP', payload: 'confirm' });
        }
      },
      () => setLocationMessage(t('riderHome.gpsPermission', 'Location permission is needed to use your current position.')),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [city, destination, dispatch, t]);

  // Auto-detect the rider's GPS position as pickup when the route step opens
  // (subject to location permission). Retries once per step entry; never
  // overrides a pickup the rider already set.
  const gpsAutoDetectRef = useRef(false);
  useEffect(() => {
    if (bookingStep !== 'location') {
      gpsAutoDetectRef.current = false;
      return;
    }
    if (gpsAutoDetectRef.current || hasValidLocation(pickup)) return;
    gpsAutoDetectRef.current = true;
    locateCurrentPosition();
  }, [bookingStep, pickup, locateCurrentPosition]);

  const handlePickupSelect = useCallback(
    (location) => {
      dispatch({ type: 'SET_PICKUP', payload: location });
      if (hasValidLocation(location) && hasValidLocation(destination)) {
        dispatch({ type: 'SET_BOOKING_STEP', payload: 'confirm' });
      }
    },
    [dispatch, destination]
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

  const handleCancelSuccess = useCallback(() => {
    clearActiveRideTracking();
    notifyRideCancelled();
    dispatch({ type: 'RIDE_CANCELLED' });
  }, [clearActiveRideTracking, dispatch, notifyRideCancelled]);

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
            <h1 className="rider-home__idle-greeting">{t("riderDashboard.greeting", { name: profile?.first_name || t("riderDashboard.guest", "there"), defaultValue: "Hi, {{name}} 👋" })}</h1>
            <p className="rider-home__idle-subtitle">{t("riderDashboard.whereTo", "Where are you going?")}</p>
            <div className="rider-home__service-choice" role="group" aria-label={t("riderHome.chooseService", "Choose a service")}>
              <button type="button" className="rider-home__service-choice-taxi" onClick={handleDestinationFocus}>
                <strong>{t("riderHome.bookTaxi", "Book a taxi")}</strong>
                <span>{t("riderHome.bookTaxiHint", "Ride across Mauritania")}</span>
              </button>
              <button type="button" className="rider-home__service-choice-delivery" onClick={() => handleNavigate("/delivery?intent=order")}>
                <strong>{t("riderHome.requestDelivery", "Request a delivery")}</strong>
                <span>{t("riderHome.requestDeliveryHint", "Send a parcel with a courier")}</span>
              </button>
            </div>
            <button className="rider-home__lyft-search-card" type="button" onClick={handleDestinationFocus}>
              <span aria-hidden="true">⌕</span>
              <strong>{tr("ui.search_destination", "Search destination")}</strong>
            </button>
            <div className="rider-home__shortcuts">
              <button type="button" className="rider-home__shortcut" onClick={() => handleNavigate('/saved-places')}>
                <span className="rider-home__shortcut-icon" aria-hidden="true">⌂</span>{tr("geo.saved", "Saved")}</button>
              <button type="button" className="rider-home__shortcut" onClick={() => handleNavigate('/rider-history')}>
                <span className="rider-home__shortcut-icon" aria-hidden="true">🕐</span>{tr("driverHome.trips", "Trips")}</button>
              <button type="button" className="rider-home__shortcut" onClick={() => handleNavigate('/rider-profile')}>
                <span className="rider-home__shortcut-icon" aria-hidden="true">👤</span>{tr("settings.profile", "Profile")}</button>
            </div>
            <ServiceHub onNavigate={handleNavigate} />
            <div className="rider-home__saved">
              <div>
                <span>{tr("riderDashboard.savedPlaces", "Saved places")}</span>
                <button type="button" onClick={() => handleNavigate('/saved-places')}>{tr("ui.see_all", "See all")}</button>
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
                  <span>{t('riderHome.setYourRoute', 'Set your route')}</span>
                  <h2>{t('riderHome.routeHeading', 'Pickup, stops, and drop-off')}</h2>
                </div>
              </div>
              <div className="location-stack">
                <LocationInput
                  label={t('riderHome.pickup', 'Pickup')}
                  value={pickup?.label || ''}
                  city={city}
                  onSelect={handlePickupSelect}
                  variant="pickup"
                  placeholder={t('riderHome.searchPickup', 'Search pickup location...')}
                />
                <GeoAddressFields
                  mode="precision"
                  title={t('geo.pickupDetails', 'Pickup details')}
                  city={city}
                  value={pickup?.geo || {}}
                  onChange={(geo) => {
                    const confirmed = ["verified", "gps", "map", "saved", "recent"].includes(geo.source)
                      && Number.isFinite(Number(geo.lat))
                      && Number.isFinite(Number(geo.lng));
                    handlePickupSelect({
                      label: geo.label || pickup?.label || "",
                      position: confirmed ? [Number(geo.lat), Number(geo.lng)] : null,
                      city,
                      geo,
                      needsMap: !confirmed,
                    });
                  }}
                />
                {stops.map((stop, index) => (
                  <div key={`stop-input-${index}`} className="location-stack__stop-row">
                    <LocationInput
                      label={`${t('riderHome.stop', 'Stop')} ${index + 1}`}
                      value={stop?.label || ''}
                      city={city}
                      onSelect={(location) => handleUpdateStop(index, location)}
                      variant="stop"
                    />
                    <button
                      type="button"
                      className="location-stack__remove-stop"
                      onClick={() => handleRemoveStop(index)}
                      aria-label={`Remove stop ${index + 1}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
                {stops.length < MAX_STOPS && (
                  <div className="location-stack__add-row">
                    <button
                      type="button"
                      className="rider-home__add-stop-btn"
                      onClick={handleFocusAddStop}
                    >
                      + {t('riderHome.addStop', 'Add stop')} ({stops.length}/{MAX_STOPS})
                    </button>
                    {showAddStopInput && (
                      <LocationInput
                        label={`${t('riderHome.addStop', 'Add stop')} ${stops.length + 1}`}
                        value=""
                        city={city}
                        onSelect={(location) => {
                          handleAddStop(location);
                          setShowAddStopInput(false);
                        }}
                        variant="stop"
                        inputRef={addStopInputRef}
                      />
                    )}
                  </div>
                )}
                <LocationInput
                  label={t('riderHome.destination', 'Destination')}
                  value={destination?.label || ''}
                  city={city}
                  onSelect={handleDestinationSelect}
                  onFocus={handleDestinationFocus}
                  variant="destination"
                  placeholder={t('riderHome.searchDestination', 'Search destination location...')}
                />
                <GeoAddressFields
                  mode="precision"
                  title={t('geo.destinationDetails', 'Destination details')}
                  city={city}
                  value={destination?.geo || {}}
                  onChange={(geo) => {
                    const confirmed = ["verified", "gps", "map", "saved", "recent"].includes(geo.source)
                      && Number.isFinite(Number(geo.lat))
                      && Number.isFinite(Number(geo.lng));
                    handleDestinationSelect({
                      label: geo.label || destination?.label || "",
                      position: confirmed ? [Number(geo.lat), Number(geo.lng)] : null,
                      city,
                      geo,
                      needsMap: !confirmed,
                    });
                  }}
                />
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
                  {t('riderHome.requestRide', 'Request Ride →')}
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
        >{tr("ui.updated_yala_ride_terms_require_your_acceptance_before_you_c", "Updated Yala Ride terms require your acceptance before you can request a ride.")}</div>
      ) : null}
      {rideStatusMessage ? (
        <div className="rider-home__status-toast" role="status" aria-live="polite">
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
        />
      </div>

      {bookingStep === 'idle' && (
        <>
          <header className="rider-home__top-bar">
            <button className="rider-home__menu-btn" type="button" onClick={() => setShowMenu(true)} aria-label={tr("ui.open_rider_menu", "Open rider menu")}>
              <span className="rider-home__menu-icon" aria-hidden="true" />
            </button>
          </header>
          <button className="rider-home__floating-search" type="button" onClick={handleDestinationFocus}>
            <span aria-hidden="true">⌕</span>
            <strong>{t("riderDashboard.whereToPlaceholder", "Where to?")}</strong>
          </button>
          <div className="rider-home__map-caption">
            <strong>{t("riderDashboard.youAreHere", "You are here")}</strong>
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
