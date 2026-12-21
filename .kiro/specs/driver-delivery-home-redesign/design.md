# Design Document: Driver/Delivery Home Redesign

## Overview

This redesign addresses 7 approved corrections for YALA Driver and YALA Delivery mobile applications. The design replaces the current home screen with a modern, YALA-branded interface featuring a large GO ONLINE button, compact online indicator, daily earnings card, expandable bottom sheet, proper mobile layout with safe areas, and YALA corporate design system while preserving all existing functionality.

## Architecture

### Component Architecture

```
┌──────────────────────────────────────────────────────────┐
│              DriverDeliveryHomeRedesign                  │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │              TopSection Component                  │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  DailyEarningsCard (MRU display)            │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  │  ┌─────┐ (only when online)                        │  │
│  │  │ONLINE│                                          │  │
│  │  └─────┘                                           │  │
│  └────────────────────────────────────────────────────┘  │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │         MainContent (Map/Assignments)              │  │
│  │  - Map view                                        │  │
│  │  - Active assignment display                       │  │
│  │  - Assignment list (if no active ride)             │  │
│  └────────────────────────────────────────────────────┘  │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │           BottomSheetPanel Component               │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  BottomSheetTrigger (collapsed state)        │  │  │
│  │  │  "▶ Expand Panel"                            │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  Expanded Content:                           │  │  │
│  │  │  • GPS Controls                              │  │  │
│  │  │  • Dispatch Settings                         │  │  │
│  │  │  • Security Controls                         │  │  │
│  │  │  • Earnings History                          │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────────────┘  │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │           GoOnlineButton (only offline)            │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │  🛞 GO ONLINE                                 │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────────────┘  │
│                                                          │
└──────────────────────────────────────────────────────────┘
```

### Data Flow

```
DriverDeliveryHomeRedesign (Container)
  ├─ State Management
  │  ├─ status: 'online' | 'offline' | 'busy'
  │  ├─ currentEarnings: number
  │  ├─ todayEarnings: number
  │  ├─ lastUpdate: Date
  │  ├─ language: 'en' | 'fr'
  │  ├─ bottomSheetExpanded: boolean
  │  └─ appType: 'driver' | 'delivery'
  │
  ├─ useEffect: fetch earnings from API
  │  ├─ Endpoint: /api/earnings/today/
  │  ├─ Polling: 30 seconds
  │  └─ Real-time: WebSocket for live updates
  │
  ├─ useEffect: check user status
  │  ├─ Endpoint: /api/driver/status/
  │  └─ WebSocket: status changes
  │
  ├─ TopSection Component
  │  ├─ DailyEarningsCard (status, language)
  │  └─ OnlineIndicatorBadge (status)
  │
  ├─ MainContent Component
  │  ├─ MapView (position, assignments)
  │  └─ ActiveAssignmentDisplay (assignment)
  │
  ├─ BottomSheetPanel Component
  │  ├─ BottomSheetTrigger (onPress: toggleExpand)
  │  └─ BottomSheetContent (expanded state)
  │     ├─ GPS Controls tab
  │     ├─ Dispatch Settings tab
  │     ├─ Security Controls tab
  │     └─ Earnings History tab
  │
  └─ GoOnlineButton (status === 'offline')
     ├─ onPress: toggleOnlineStatus()
     ├─ Icon: steering wheel (driver) or delivery box (delivery)
     └─ Loading state during API call
```

## Components and Interfaces

### 1. DriverDeliveryHomeRedesign (Container)

**Path:** `frontend/src/driver/components/DriverDeliveryHomeRedesign.js`

Orchestrates all child components, manages state via hooks, connects to APIs and WebSocket.

**Props:**
```typescript
interface HomeRedesignProps {
  appType: 'driver' | 'delivery';
  user: User;
  navigation: NavigationProp<any>;
}
```

### 2. TopSection Component

**Path:** `frontend/src/driver/components/TopSection.js`

Contains daily earnings card and online status indicator.

**Sub-components:**
- DailyEarningsCard
- OnlineIndicatorBadge

**Props:**
```typescript
interface TopSectionProps {
  todayEarnings: number;
  currency: 'MRU';
  language: 'en' | 'fr';
  status: 'online' | 'offline' | 'busy';
  lastUpdate: Date;
}
```

### 3. DailyEarningsCard

**Path:** `frontend/src/driver/components/DailyEarningsCard.js`

Displays current day's earnings in MRU with translations.

**Props:**
```typescript
interface DailyEarningsCardProps {
  amount: number;
  currency: 'MRU';
  language: 'en' | 'fr';
  lastUpdated: Date;
}
```

**Translations:**
- English: "Daily Earnings", "Updated"
- French: "Revenus du jour", "Mis à jour"

### 4. OnlineIndicatorBadge

**Path:** `frontend/src/driver/components/OnlineIndicatorBadge.js`

Compact online status indicator (shown when online).

**Props:**
```typescript
interface OnlineIndicatorBadgeProps {
  status: 'online' | 'offline' | 'busy';
}
```

### 5. MainContent Component

**Path:** `frontend/src/driver/components/MainContent.js`

Contains map view and active assignment display.

**Props:**
```typescript
interface MainContentProps {
  status: 'online' | 'offline' | 'busy';
  activeAssignment: Assignment | null;
  userLocation: Location | null;
}
```

### 6. BottomSheetPanel Component

**Path:** `frontend/src/driver/components/BottomSheetPanel.js`

Expandable bottom panel with tabs for controls and information.

**Props:**
```typescript
interface BottomSheetPanelProps {
  expanded: boolean;
  onToggleExpand: () => void;
  appType: 'driver' | 'delivery';
}
```

### 7. BottomSheetTrigger

**Path:** `frontend/src/driver/components/BottomSheetTrigger.js`

Compact trigger that expands to show bottom sheet.

**Props:**
```typescript
interface BottomSheetTriggerProps {
  expanded: boolean;
  onToggle: () => void;
}
```

### 8. BottomSheetContent

**Path:** `frontend/src/driver/components/BottomSheetContent.js`

Expanded content with tabs for GPS, dispatch, security, and earnings.

**Props:**
```typescript
interface BottomSheetContentProps {
  appType: 'driver' | 'delivery';
}
```

### 9. GoOnlineButton

**Path:** `frontend/src/driver/components/GoOnlineButton.js`

Large GO ONLINE button (shown when offline).

**Props:**
```typescript
interface GoOnlineButtonProps {
  appType: 'driver' | 'delivery';
  status: 'online' | 'offline' | 'busy';
  onPress: () => void;
  loading: boolean;
}
```

### 10. GPSControls

**Path:** `frontend/src/driver/components/GPSControls.js`

GPS status and settings in bottom sheet.

### 11. DispatchSettings

**Path:** `frontend/src/driver/components/DispatchSettings.js`

Dispatch preferences in bottom sheet.

### 12. SecurityControls

**Path:** `frontend/src/driver/components/SecurityControls.js`

Security settings and authentication in bottom sheet.

### 13. EarningsHistory

**Path:** `frontend/src/driver/components/EarningsHistory.js`

Earnings history in bottom sheet.

## Data Models

### Application State

```typescript
interface AppState {
  appType: 'driver' | 'delivery';
  user: User;
  session: Session;
  status: 'online' | 'offline' | 'busy';
  location: Location | null;
  assignments: Assignment[];
  earnings: Earnings;
  language: 'en' | 'fr';
  security: SecurityState;
  settings: Settings;
}
```

### User Model

```typescript
interface User {
  id: string;
  name: string;
  phone: string;
  email: string;
  avatar: string;
  status: 'active' | 'inactive' | 'suspended';
  role: 'driver' | 'delivery' | 'admin';
  createdAt: Date;
}
```

### Earnings Model

```typescript
interface Earnings {
  today: number;
  thisWeek: number;
  thisMonth: number;
  allTime: number;
  currency: 'MRU';
  lastUpdated: Date;
  breakdown: {
    trips: number;
    deliveries: number;
    bonuses: number;
    cancellations: number;
  };
}
```

### Assignment Model

```typescript
interface Assignment {
  id: string;
  type: 'ride' | 'delivery';
  status: 'pending' | 'accepted' | 'in_progress' | 'completed' | 'cancelled';
  source: Location;
  destination: Location;
  details: AssignmentDetails;
  assignedAt: Date;
  completedAt: Date | null;
}
```

### Location Model

```typescript
interface Location {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: Date;
  speed: number;
  heading: number;
}
```

## Styling System

### YALA Corporate Design Tokens

```typescript
const YALA_COLORS = {
  primary: '#006233',      // Green
  primaryDark: '#004a25',  // Darker green for pressed states
  secondary: '#FFC400',    // Gold
  accent: '#D01C1F',       // Red
  white: '#FFFFFF',
  background: '#F5F5F5',
  textPrimary: '#333333',
  textSecondary: '#666666',
  textMuted: '#999999',
  border: '#E0E0E0',
  success: '#006233',
  warning: '#D01C1F'
};

const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48
};

const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  full: 9999
};

const SHADOWS = {
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 8
  }
};
```

### Component Styling Examples

```typescript
// Daily Earnings Card
const dailyEarningsCard = {
  container: {
    backgroundColor: YALA_COLORS.white,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.xs,
    ...SHADOWS.sm
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  title: {
    fontSize: 14,
    color: YALA_COLORS.textSecondary,
    fontWeight: '500'
  },
  currencyLabel: {
    fontSize: 12,
    color: YALA_COLORS.primary,
    fontWeight: '600'
  },
  amount: {
    fontSize: 28,
    color: YALA_COLORS.primary,
    fontWeight: '700',
    marginTop: SPACING.xs
  },
  lastUpdated: {
    fontSize: 12,
    color: YALA_COLORS.textMuted,
    marginTop: SPACING.xs
  }
};

// Online Indicator Badge
const onlineIndicator = {
  container: {
    position: 'absolute',
    top: SPACING.md,
    right: SPACING.md,
    backgroundColor: YALA_COLORS.primary,
    paddingHorizontal: SPACING.sm * 1.5,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs
  },
  indicator: {
    width: 8,
    height: 8,
    backgroundColor: YALA_COLORS.white,
    borderRadius: RADIUS.full
  },
  text: {
    fontSize: 12,
    color: YALA_COLORS.white,
    fontWeight: '600'
  }
};

// GO ONLINE Button
const goOnlineButton = {
  container: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 32 + safeAreaBottom : 32,
    left: SPACING.md,
    right: SPACING.md,
    backgroundColor: YALA_COLORS.primary,
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.lg
  },
  iconContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm
  },
  icon: {
    width: 24,
    height: 24,
    tintColor: YALA_COLORS.white
  },
  text: {
    fontSize: 18,
    color: YALA_COLORS.white,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2
  }
};

// Bottom Sheet Trigger
const bottomSheetTrigger = {
  container: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 32 + safeAreaBottom : 32,
    left: SPACING.md,
    right: SPACING.md,
    backgroundColor: YALA_COLORS.white,
    borderRadius: RADIUS.xxl,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    ...SHADOWS.md
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: YALA_COLORS.textMuted,
    borderRadius: RADIUS.sm
  },
  title: {
    fontSize: 16,
    color: YALA_COLORS.textPrimary,
    fontWeight: '600'
  },
  chevron: {
    color: YALA_COLORS.textSecondary
  }
};
```

## Mobile Layout

### Safe Area Implementation

```typescript
import { Platform, SafeAreaView, PlatformOS } from 'react-native';

// iOS Safe Areas
const safeAreaInsets = {
  top: Platform.OS === 'ios' ? 47 : 24,    // Status bar height
  bottom: Platform.OS === 'ios' ? 34 : 16, // Home indicator
  left: 0,
  right: 0
};

// Android Safe Areas
const androidSafeArea = {
  top: 24,  // Status bar
  bottom: 16, // Navigation bar
  left: 0,
  right: 0
};

// Responsive Breakpoints
const breakpoints = {
  phone: { maxWidth: 480 },
  phablet: { maxWidth: 600 },
  tablet: { maxWidth: 768 }
};

// Thumb Zone Calculation (Bottom 20% of screen)
const thumbZoneHeight = (screenHeight * 0.2);
```

### Layout Structure

```
┌─────────────────────────────────────┐
│  Status Bar (safe area top)         │
├─────────────────────────────────────┤
│  Top Section (Earnings + Status)    │
│  ┌─────────────────────────────┐    │
│  │  Daily Earnings Card        │    │
│  │  ┌───────────────────────┐  │    │
│  │  │  Title   │ MRU  │      │  │    │
│  │  │  Amount               │  │    │
│  │  │  Last Updated         │  │    │
│  │  └───────────────────────┘  │    │
│  └─────────────────────────────┘    │
│  ┌─────┐                            │
│  │ONLINE│  (if online)              │
│  └─────┘                            │
├─────────────────────────────────────┤
│  Main Content (Map/Assignments)     │
│                                     │
│                                     │
│                                     │
├─────────────────────────────────────┤
│  Bottom Sheet (Collapsible)         │
│  ┌─────────────────────────────┐    │
│  │  🕓  Expand Panel          ▼ │    │
│  └─────────────────────────────┘    │
│  ┌─────────────────────────────┐    │
│  │  GPS | Dispatch | Security  │    │
│  │  Earnings History            │    │
│  │                              │    │
│  └─────────────────────────────┘    │
├─────────────────────────────────────┤
│  Go Online Button (if offline)      │
│  ┌─────────────────────────────┐    │
│  │  🛞  GO ONLINE             │    │
│  └─────────────────────────────┘    │
│  (safe area bottom)                 │
└─────────────────────────────────────┘
```

### Platform-Specific Adjustments

**iOS:**
- Safe areas respected via SafeAreaView
- Bottom sheet avoids home indicator
- Pull-down gesture for bottom sheet expansion

**Android:**
- Safe areas respected via WindowInsets
- Navigation bar gap respected
- Bottom sheet slides up with system animation

## State Management

### State Transitions

```
Offline → Online: GO ONLINE clicked
Offline → Busy: Assignment accepted
Online → Offline: GO OFFLINE clicked
Online → Busy: Assignment accepted
Busy → Online: Assignment completed
Busy → Offline: Assignment cancelled
Online → Offline: Session timeout
Online → Offline: App closed
```

### State Hooks

```typescript
const [status, setStatus] = useState<'online' | 'offline' | 'busy'>('offline');
const [todayEarnings, setTodayEarnings] = useState<number>(0);
const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
const [language, setLanguage] = useState<'en' | 'fr'>('en');
const [bottomSheetExpanded, setBottomSheetExpanded] = useState<boolean>(false);
const [appType, setAppType] = useState<'driver' | 'delivery'>('driver');
```

### Earnings Updates

```typescript
// Real-time earnings update strategy
const earningsUpdateStrategy = {
  polling: {
    interval: 30000, // 30 seconds
    trigger: 'active_assignment' | 'manually'
  },
  push: {
    websocket: 'wss://api.yala.com/earnings',
    trigger: 'assignment_completed' | 'bonus_awarded'
  }
};
```

## API Endpoints

### Earnings

- **Endpoint:** `/api/earnings/today/`
- **Method:** GET
- **Description:** Get today's earnings for the user
- **Response:** `Earnings` object

### Status Toggle

- **Endpoint:** `/api/driver/status/toggle/`
- **Method:** POST
- **Description:** Toggle between online and offline status
- **Request Body:** `{ status: 'online' | 'offline' }`
- **Response:** `{ status: 'online' | 'offline' }`

### Session Status

- **Endpoint:** `/api/driver/status/`
- **Method:** GET
- **Description:** Get current session status
- **Response:** `{ status: 'online' | 'offline' | 'busy' }`

### Active Assignment

- **Endpoint:** `/api/assignments/active/`
- **Method:** GET
- **Description:** Get current active assignment (if any)
- **Response:** `Assignment | null`

## Security Controls

### Implementation

1. **Authentication**
   - Biometric unlock for app restart
   - Session timeout after 15 minutes idle
   - Auto-logout on suspicious activity

2. **Data Protection**
   - End-to-end encryption for assignments
   - Secure storage for credentials
   - Network security configuration

3. **Privacy**
   - Location data anonymization
   - GDPR compliance for EU users
   - Data retention policies

## Error Handling

### Error States

```typescript
interface ErrorState {
  hasError: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  retryCallback: (() => void) | null;
}
```

### Error Scenarios

1. **Location Permission Denied**
   - Show alert with instructions
   - Provide "Settings" button
   - Retry option available

2. **GPS Signal Lost**
   - Show warning indicator
   - Attempt reconnection every 5 seconds
   - Max 3 retries before error state

3. **Network Error**
   - Show offline indicator
   - Queue local changes
   - Sync on reconnect

4. **Earnings API Failure**
   - Show last known value
   - Retry every 30 seconds
   - Show error icon after 3 failures

## Performance Requirements

- **Initial Load:** < 2 seconds
- **Screen Transitions:** < 300ms
- **Earnings Update:** < 1 second
- **Bottom Sheet Animation:** 300ms with smooth 60fps
- **Memory Usage:** < 150MB on modern devices

## Accessibility

1. **Screen Reader Support**
   - All interactive elements labeled
   - Dynamic content announcements
   - Semantic heirarchy maintained

2. **Touch Targets**
   - Minimum 44x44pt for all interactive elements
   - GO ONLINE button: 56x56pt (extra large)

3. **Contrast**
   - Text on background: ≥ 4.5:1 ratio
   - Primary button: ≥ 7:1 ratio

4. **Color Blindness**
   - Icons accompanied by text
   - Color not sole indicator of state
   - Alternative visual cues provided

## Implementation Plan

### Phase 1: Core Components (Week 1)

**Tasks:**
1. Create base component library (Button, Card, Badge)
2. Implement Daily Earnings Card
3. Implement Online Status Indicator
4. Create bottom sheet component
5. Implement GO ONLINE button

**Deliverables:**
- Component library documentation
- Basic implementation tests

### Phase 2: Integration (Week 2)

**Tasks:**
1. Integrate state management
2. Connect GPS services
3. Connect dispatch system
4. Implement earnings tracking
5. Add translation support

**Deliverables:**
- Working prototype
- Integration tests

### Phase 3: Polish (Week 3)

**Tasks:**
1. Accessibility improvements
2. Performance optimization
3. Animation refinement
4. Cross-device testing
5. Security audit

**Deliverables:**
- Final release candidate
- Performance report
- Security review

### Phase 4: Deployment (Week 4)

**Tasks:**
1. App Store submission
2. Monitoring setup
3. Documentation finalization
4. Training materials
5. Rollback plan

**Deliverables:**
- Published app update
- Deployment report
- User documentation

## Testing Strategy

### Unit Tests

```typescript
describe('DailyEarningsCard', () => {
  it('displays earnings in MRU currency', () => {
    const component = render(<DailyEarningsCard earnings={1500} />);
    expect(component.getByText('MRU')).toBeDefined();
    expect(component.getByText('1,500')).toBeDefined();
  });

  it('translates to French when language is fr', () => {
    const component = render(
      <DailyEarningsCard earnings={1500} language="fr" />
    );
    expect(component.getByText('Revenus du jour')).toBeDefined();
  });

  it('updates in real-time', async () => {
    const component = render(<DailyEarningsCard earnings={0} />);
    act(() => jest.advanceTimersByTime(30000));
    expect(component.getByText('1,500')).toBeDefined();
  });
});

describe('BottomSheet', () => {
  it('expands on tap', () => {
    const component = render(<BottomSheet />);
    component.getByText('Expand Panel').simulate('press');
    expect(component.getByText('GPS Controls')).toBeDefined();
  });

  it('respects safe areas on iOS', () => {
    const component = render(<BottomSheet platform="ios" />);
    const paddingBottom = component.props.style.paddingBottom;
    expect(paddingBottom).toBeGreaterThanOrEqual(34);
  });
});
```

### Integration Tests

1. **End-to-end user flow**
   - Open app → Verify earnings display → Tap GO ONLINE
   - Verify online indicator → Expand bottom sheet → Access controls

2. **State transitions**
   - Online → Busy → Online flow
   - Assignment acceptance and completion

3. **Multi-language support**
   - English → French → English transitions
   - All text properly localized

## Conclusion

This design provides a comprehensive solution for the driver/delivery home screen redesign. All 7 approved corrections are addressed while maintaining existing functionality.

**Requirements Coverage:**
- **R1: GO ONLINE Button Redesign** → Large green button with appropriate icon
- **R2: Compact Online Status Indicator** → Badge shown when online, button hidden
- **R3: Daily Earnings Card** → Top card with MRU display and translations
- **R4: Bottom Panel Redesign** → Compact expandable bottom sheet
- **R5: Mobile Layout with Safe Areas** → iOS and Android safe area implementation
- **R6: YALA Corporate Design System** → Green #006233, Gold #FFC400, Red #D01C1F
- **R7: Functionality Preservation** → GPS, dispatch, earnings, security controls preserved