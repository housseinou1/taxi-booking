# Requirements Document

## Introduction

Urgent home screen corrections for YALA Driver and YALA Delivery apps. Based on Lyft reference design while maintaining YALA's corporate design.

## Glossary

- **GO ONLINE BUTTON**: Large rounded button at bottom to toggle driver/courier availability
- **ONLINE STATUS INDICATOR**: Compact green indicator when available (replaces large button)
- **EARNINGS CARD**: Prominent daily earnings display at top of screen
- **MAP VIEW**: Full-viewport map component
- **STATUS PANEL**: Bottom sheet with contextual information

## Requirements

### Requirement 1: GO ONLINE BUTTON (Offline State)

#### User Story

As a driver/courier, I want to easily toggle my availability so I can start accepting rides/deliveries.

#### Acceptance Criteria

- [ ] While OFFLINE, display a large rounded button at the bottom of the screen with YALA green (#006233), white text, steering wheel icon (Driver) or delivery icon (Delivery)
- [ ] Button must be at least 56px in height for accessibility
- [ ] Text must be bold and centered
- [ ] Icon must be centered above or to the left of text

### Requirement 2: COMPACT ONLINE STATUS (Online State)

#### User Story

As a driver/courier, I want to see my availability status clearly without taking up much screen space.

#### Acceptance Criteria

- [ ] While ONLINE, hide the large GO ONLINE button
- [ ] Display a compact green ONLINE indicator instead
- [ ] Map expands to fill available space when button is hidden
- [ ] Online indicator must be tappable to open menu for going offline

### Requirement 3: EARNINGS AT TOP

#### User Story

As a driver/courier, I want to see my daily earnings at a glance without scrolling or opening panels.

#### Acceptance Criteria

- [ ] Move daily earnings from bottom panel to top of screen
- [ ] Display in MRU format (e.g., '540.00 MRU')
- [ ] Label must support translations: 'Gains du jour' (FR) / 'أرباح اليوم' (AR) / 'Daily Earnings' (EN)
- [ ] Earnings must be visible whether ONLINE or OFFLINE
- [ ] Earnings card must float above map without blocking view

### Requirement 4: REMOVE EXCESSIVE BOTTOM PANEL

#### User Story

As a driver/courier, I want the interface to be clean and not waste screen space with empty white panels.

#### Acceptance Criteria

- [ ] Remove large empty white panel from bottom of screen
- [ ] Replace with compact, expandable bottom sheet
- [ ] Bottom sheet must show trip/delivery statistics when active
- [ ] Bottom sheet must show ONLINE/OFFLINE status when inactive
- [ ] Bottom sheet must have minimal whitespace and professional design

### Requirement 5: MOBILE LAYOUT

#### User Story

As a mobile app user, I want the interface to respect device safe areas and not overlap system UI elements.

#### Acceptance Criteria

- [ ] Respect iOS safe areas (top: 20px, bottom: 34px for iPhone X+)
- [ ] Respect Android system bars (status bar, navigation bar)
- [ ] No overlapping with status bar or navigation
- [ ] Maintain professional spacing throughout
- [ ] Preserve YALA Delivery bottom navigation if applicable

### Requirement 6: CORPORATE DESIGN

#### User Story

As a YALA user, I want to see consistent corporate branding throughout the app.

#### Acceptance Criteria

- [ ] Green: #006233 for primary actions
- [ ] Gold: #FFC400 for highlights and special indicators
- [ ] Red: #D01C1F for negative actions and warnings
- [ ] White: #FFFFFF for text on dark backgrounds
- [ ] Complete French, Arabic, English support throughout
- [ ] Backdrop blur: blur(12px) for modern glass effect

### Requirement 7: FUNCTIONALITY & SECURITY

#### User Story

As a driver/courier, I want all my functionality preserved while getting an improved interface.

#### Acceptance Criteria

- [ ] Preserve GPS tracking functionality
- [ ] Preserve dispatch system integration
- [ ] Preserve incoming ride/delivery requests
- [ ] Preserve earnings calculations
- [ ] Preserve account eligibility checks
- [ ] Preserve security controls
- [ ] Going online/offline must be silent (no confirmation dialogs, immediate effect)

### Requirement 8: APP-SPECIFIC Customization

#### User Story

As a user of either YALA Driver or YALA Delivery, I want the interface to reflect the appropriate app identity.

#### Acceptance Criteria

- [ ] YALA Driver: steering wheel icon for GoOnlineButton
- [ ] YALA Delivery: delivery package icon for GoOnlineButton
- [ ] Driver terminology throughout YALA Driver app
- [ ] Courier terminology throughout YALA Delivery app

## Out of Scope

- YALA Rider app modifications
- Admin Dashboard modifications
- Website modifications
- iOS App Store submission process

## Technical Constraints

- Reuse existing backend APIs (no changes required)
- Reuse existing i18n system for translations
- Reuse existing state management patterns
- No breaking changes to existing functionality
- Must work on both Android and iOS
- Must support responsive design for different screen sizes