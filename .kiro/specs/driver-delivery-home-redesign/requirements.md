# Requirements Document

## Introduction

This document specifies the urgent home screen corrections for the YALA Driver and YALA Delivery mobile applications. The corrections address UI/UX issues including button sizing, online status indication, earnings display, layout structure, and adherence to YALA corporate design guidelines while preserving all existing functionality.

## Glossary

- **YALA Driver**: Mobile application for drivers to accept and complete taxi booking requests
- **YALA Delivery**: Mobile application for delivery personnel to accept and complete delivery requests
- **System**: Refers to both YALA Driver and YALA Delivery applications
- **GO ONLINE Button**: Primary action button that enables driver/delivery personnel to receive assignments
- **Online Status Indicator**: Small badge displaying when the app is active and available for assignments
- **Daily Earnings Card**: Primary information panel showing current day's earnings in Mauritian Rupees (MRU)
- **Bottom Sheet**: Expandable UI panel that slides up from the bottom of the screen

## Requirements

### Requirement 1: GO ONLINE Button Redesign

**User Story:** As a driver or delivery personnel, I want a clearly visible GO ONLINE button so that I can easily activate my availability for assignments.

#### Acceptance Criteria

1. WHEN the application loads, THE System SHALL display a large GO ONLINE button at the bottom of the screen
2. THE GO ONLINE Button SHALL have a green background with hex color #006233
3. WHERE the application is YALA Driver, THE GO ONLINE Button SHALL display a steering wheel icon
4. WHERE the application is YALA Delivery, THE GO ONLINE Button SHALL display a delivery icon
5. IF the button is pressed, THEN THE System SHALL transition to online status

### Requirement 2: Compact Online Status Indicator

**User Story:** As a driver or delivery personnel, I want a compact online indicator when available so that I can see my status without obstructing the interface.

#### Acceptance Criteria

1. WHILE the System is in online status, THE System SHALL hide the large GO ONLINE button
2. WHILE the System is in online status, THE System SHALL display a compact ONLINE indicator
3. THE Compact ONLINE Indicator SHALL be positioned as a small badge near the top navigation area
4. THE Compact ONLINE Indicator SHALL display "ONLINE" text with green color #006233

### Requirement 3: Daily Earnings Card

**User Story:** As a driver or delivery personnel, I want to see my daily earnings prominently displayed so that I can track my earnings in real-time.

#### Acceptance Criteria

1. WHEN the application loads, THE System SHALL display a daily earnings card at the top of the screen
2. THE Daily Earnings Card SHALL display the current day's earnings in Mauritian Rupees (MRU)
3. WHERE the user's language is set to French, THE System SHALL display French translations for earnings labels
4. WHERE the user's language is set to English, THE System SHALL display English translations for earnings labels
5. THE Daily Earnings Card SHALL update in real-time as earnings are recorded

### Requirement 4: Bottom Panel Redesign

**User Story:** As a driver or delivery personnel, I want a compact expandable bottom panel so that the interface is not cluttered with excessive white space.

#### Acceptance Criteria

1. WHEN the application loads, THE System SHALL replace the excessive white panel with a compact UI element
2. WHEN the user taps the compact element, THEN THE System SHALL expand it into a bottom sheet
3. THE Bottom Sheet SHALL slide up from the bottom of the screen
4. WHERE the bottom sheet is expanded, THE System SHALL show additional controls and information

### Requirement 5: Mobile Layout with Safe Areas

**User Story:** As a driver or delivery personnel using mobile devices, I want the interface to respect safe areas so that all content is visible and accessible.

#### Acceptance Criteria

1. WHEN the application runs on mobile devices, THE System SHALL respect safe area margins
2. WHERE the device has a notch or home indicator, THE System SHALL position all interactive elements within safe area boundaries
3. THE Bottom Sheet SHALL be positioned to avoid the home indicator area on iOS devices
4. THE GO ONLINE Button SHALL be positioned within reach zone for thumb operation

### Requirement 6: YALA Corporate Design System

**User Story:** As a driver or delivery personnel, I want to see consistent YALA branding so that I recognize the app as part of the YALA family.

#### Acceptance Criteria

1. THE System SHALL use green #006233 as the primary brand color
2. THE System SHALL use gold #FFC400 as the secondary brand color
3. THE System SHALL use red #D01C1F as the accent color for warnings and actions
4. WHERE the application is YALA Driver, ALL icons SHALL follow YALA Driver icon style guidelines
5. WHERE the application is YALA Delivery, ALL icons SHALL follow YALA Delivery icon style guidelines

### Requirement 7: Functionality Preservation

**User Story:** As a driver or delivery personnel, I want all existing functionality preserved so that I can continue to use all features without disruption.

#### Acceptance Criteria

1. THE System SHALL preserve GPS functionality for location tracking
2. THE System SHALL preserve dispatch functionality for receiving assignments
3. THE System SHALL preserve earnings functionality for tracking income
4. THE System SHALL preserve security controls for user authentication and data protection
5. WHEN any UI changes are applied, THEN ALL existing functionality SHALL remain fully operational

## Requirements Traceability

| ID | Requirement | Priority | Status |
|----|-------------|----------|--------|
| R1 | GO ONLINE Button Redesign | High | Approved |
| R2 | Compact Online Status Indicator | High | Approved |
| R3 | Daily Earnings Card | High | Approved |
| R4 | Bottom Panel Redesign | Medium | Approved |
| R5 | Mobile Layout with Safe Areas | High | Approved |
| R6 | YALA Corporate Design System | Medium | Approved |
| R7 | Functionality Preservation | High | Approved |