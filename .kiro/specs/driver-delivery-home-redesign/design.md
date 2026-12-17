# Design Document

## Overview

Redesign home screen architecture for both YALA Driver and YALA Delivery apps. Map-first layout with floating overlays and compact status indicators. The design prioritizes mobile-first experience with proper safe area handling and YALA corporate branding.

## Architecture

### Component Hierarchy

```
HomeScreen (Container)
├── MapView (Background, Full Screen)
├── FloatingOverlays (Positioned Absolute)
│   ├── EarningsCard (Top Center)
│   └── Notifications (Top Right)
├── BottomSheet (Bottom)
│   ├── OnlineIndicator (Visible when ONLINE)
│   └── GoOnlineButton (Visible when OFFLINE)
└── Navigation (Bottom, Delivery only)
```

### State Machine

```
[OFFLINE] --> (Toggle) --> [ONLINE]
   |                          |
   +--------------------------+
   (Silent toggle)
```

## Components and Interfaces

### 1. EarningsCard Component

**File**: `frontend/src/shared/components/EarningsCard.js`

**Props**:
- `earnings` (number): Daily earnings in MRU
- `language` (string): 'fr', 'ar', 'en'
- `visible` (boolean): Show/hide component
- `isOnline` (boolean): Whether driver is currently online

**Interface**:
```typescript
interface EarningsCardProps {
  earnings: number;
  language: 'fr' | 'ar' | 'en';
  visible?: boolean;
  isOnline: boolean;
}
```

**Behavior**:
- Displays earnings in MRU format (e.g., '540.00 MRU')
- Label changes based on language:
  - FR: 'Gains du jour'
  - AR: 'أرباح اليوم'
  - EN: 'Daily Earnings'
- Floats above map with backdrop blur
- Visible when ONLINE or OFFLINE

### 2. GoOnlineButton Component

**File**: `frontend/src/driver/components/GoOnlineButton.js`  
**File**: `frontend/src/delivery/components/GoOnlineButton.js`

**Props**:
- `onToggleAvailability` (function): Callback when button pressed
- `appType` (string): 'driver' or 'delivery'

**Interface**:
```typescript
interface GoOnlineButtonProps {
  onToggleAvailability: () => void;
  appType: 'driver' | 'delivery';
}
```

**Behavior**:
- Large rounded button (56px min height, full-width)
- YALA green (#006233) background, bold white text
- Steering wheel icon for Driver, delivery package icon for Delivery
- Hidden when ONLINE

### 3. OnlineIndicator Component

**File**: `frontend/src/shared/components/OnlineIndicator.js`

**Props**:
- `isOnline` (boolean): Current availability status
- `onToggle` (function): Callback when indicator tapped

**Interface**:
```typescript
interface OnlineIndicatorProps {
  isOnline: boolean;
  onToggle: () => void;
}
```

**Behavior**:
- Compact green pill indicator
- Text: 'ONLINE'
- Shows small dot animation when active
- Tappable to open menu for going offline
- Hidden when OFFLINE

### 4. StatusPanel Component

**File**: `frontend/src/shared/components/StatusPanel.js`

**Props**:
- `isOnline` (boolean): Current availability status
- `activeTrip` (object): Current trip information (if any)
- `onExpand` (function): Callback when panel expanded
- `isExpanded` (boolean): Panel expansion state

**Interface**:
```typescript
interface StatusPanelProps {
  isOnline: boolean;
  activeTrip?: {
    id: string;
    status: string;
    destination: string;
    fare: number;
  };
  onExpand: () => void;
  isExpanded: boolean;
}
```

**Behavior**:
- Slide-up from bottom with animation
- Shows trip details when active ride exists
- Shows ONLINE/OFFLINE status when inactive
- Compact design (minimal whitespace)
- Expandable for more details

### 5. MapView Component

**File**: `frontend/src/shared/components/MapView.js`

**Props**:
- `driverLocation` (object): { lat, lng }
- `busyAreas` (array): Array of polygon coordinates
- `activeTrip` (object): Current trip information
- `mapStyle` (object): Custom map styling

**Interface**:
```typescript
interface MapViewProps {
  driverLocation: { lat: number; lng: number };
  busyAreas?: Array<Array<{ lat: number; lng: number }>>;
  activeTrip?: {
    pickup: { lat: number; lng: number };
    destination: { lat: number; lng: number };
  };
  mapStyle?: object;
}
```

**Behavior**:
- Full-screen Leaflet map
- Driver position marker with animated car icon
- Pickup/destination markers (active ride)
- Busy area polygons (when available)
- Expands to fill space when bottom panel collapsed

## Data Models

### Earnings Data Model

```typescript
interface EarningsData {
  today_earnings_mru: number;
  this_week_earnings_mru: number;
  this_month_earnings_mru: number;
  total_earnings_mru: number;
}
```

### Driver Status Model

```typescript
interface DriverStatus {
  is_online: boolean;
  is_available: boolean;
  last_location: {
    lat: number;
    lng: number;
    timestamp: string;
  };
  availability_changed_at: string;
}
```

### Trip Model

```typescript
interface Trip {
  id: string;
  status: 'pending' | 'accepted' | 'arriving' | 'in_progress' | 'completed' | 'cancelled';
  pickup: {
    address: string;
    lat: number;
    lng: number;
  };
  destination: {
    address: string;
    lat: number;
    lng: number;
  };
  fare: number;
  distance: number;
  duration: number;
}
```

## Styling

### Corporate Colors

| Color Name | Hex Code | Usage |
|------------|----------|-------|
| Primary Green | #006233 | Primary actions, buttons |
| Gold | #FFC400 | Highlights, special indicators |
| Red | #D01C1F | Negative actions, warnings |
| White | #FFFFFF | Text on dark backgrounds |
| Grey Light | #F5F5F5 | Backgrounds |
| Grey Dark | #333333 | Text on light backgrounds |

### Spacing (Mobile)

| Property | Value |
|----------|-------|
| Safe Top | 20px (iOS), 24px (Android) |
| Safe Bottom | 34px (iPhone X+), 24px (Android) |
| Component Padding | 16px |
| Button Height | 56px min |
| Border Radius | 12px |
| Icon Size | 24px |

### Transitions

| Animation | Duration | Easing |
|-----------|----------|--------|
| Button Fade | 300ms | ease-out |
| Panel Slide | 250ms | cubic-bezier(0.4, 0.0, 0.2, 1) |
| Indicator Pulse | 1500ms | infinite linear |

## Data Flow

```javascript
// Fetch driver profile and status
fetch('/drivers/me/')
  .then(profile => {
    setDriver(profile)
    setIsOnline(profile.is_online)
  })

// Fetch daily earnings
fetch('/rides/driver/earnings/')
  .then(earnings => {
    setTodayEarnings(earnings.today_earnings_mru)
  })

// Toggle availability (silent)
fetch('/drivers/availability/toggle/', { method: 'POST' })
  .then(() => setIsOnline(!isOnline))
  .catch(error => showNotification(error))
```

## Mobile Layout Adjustments

### iOS Safe Areas

| Screen | Top | Bottom |
|--------|-----|--------|
| iPhone SE (2nd gen) | 20px | 34px |
| iPhone X+ | 20px | 34px |
| iPad | 20px | 20px |

### Android System Bars

| Element | Height |
|---------|--------|
| Status Bar | 24px |
| Navigation Bar | 24px (software) |

## Correctness Properties

### Property 1: Status Consistency

**Validates: Requirements 1.1, 2.1, 2.2**

**Universal Quantification**: For all timestamps t, if isOnline(t) = true, then GoOnlineButton(t) is hidden and OnlineIndicator(t) is visible.

**Formal**: ∀t: isOnline(t) → (¬visible(GoOnlineButton, t) ∧ visible(OnlineIndicator, t))

### Property 2: Earnings Visibility

**Validates: Requirements 3.1, 3.2, 3.3**

**Universal Quantification**: For all states, EarningsCard is visible regardless of online status.

**Formal**: ∀s: visible(EarningsCard, s) = true

### Property 3: No Overlap

**Validates: Requirements 5.1, 5.2**

**Universal Quantification**: All components respect safe areas and do not overlap system UI elements.

**Formal**: ∀c ∈ Components: c.top ≥ safeArea.top ∧ c.bottom ≤ screen.height - safeArea.bottom

### Property 4: Silent Toggle

**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7**

**Universal Quantification**: When toggle button is pressed, availability changes without user confirmation.

**Formal**: ∀t: buttonPressed(t) → isOnline(t+1) = ¬isOnline(t) ∧ ¬promptShown(t)

## Error Handling

### Network Errors

- Show error notification if earnings API fails
- Retry earnings fetch after 30 seconds
- Continue showing last known earnings

### State Sync Errors

- If toggle request fails, revert local state
- Show error notification with retry option
- Log error for debugging

### Map Loading Errors

- Show error message if map fails to load
- Provide manual location entry as fallback
- Retry map initialization after 10 seconds

## Testing Strategy

### Unit Tests

- EarningsCard: Format currency, translations
- GoOnlineButton: Icon display, press handling
- OnlineIndicator: State display, visibility toggling
- StatusPanel: Expand/collapse, content rendering

### Integration Tests

- ONLINE/OFFLINE state transitions
- Earnings display with various amounts
- Safe area compliance on different devices

### Visual Regression Tests

- Compare screenshots with reference designs
- Test on multiple screen sizes
- Verify corporate color application

## App-Specific Implementations

### YALA Driver

- **File**: `frontend/src/driver/`
- **Icons**: Steering wheel for GoOnlineButton
- **Terminology**: "Driver" throughout
- **Features**: Ride acceptance, passenger ratings

### YALA Delivery

- **File**: `frontend/src/delivery/`
- **Icons**: Delivery package for GoOnlineButton
- **Terminology**: "Courier" throughout
- **Features**: Package scanning, delivery confirmation