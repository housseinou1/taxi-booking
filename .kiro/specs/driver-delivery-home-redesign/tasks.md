# Implementation Plan: Driver/Delivery Home Redesign

## Overview

This implementation creates a modern, YALA-branded home screen for both Driver and Delivery apps. The plan includes shared component infrastructure, core UI components (earnings card, online indicator, GO ONLINE button, bottom sheet), mobile layout with safe areas, YALA design system integration, and app integration for both Driver and Delivery platforms.

## Tasks

- [ ] 1. Create shared component infrastructure
  - [-] 1.1 Create component library structure
    - Create `frontend/src/shared/components` directory structure
    - Set up shared styles and design tokens file
    - Create shared interface definitions for components
    - _Requirements: R6, R7_

  - [~] 1.2 Create YALA design tokens
    - Define YALA_COLORS (primary #006233, secondary #FFC400, accent #D01C1F)
    - Define SPACING, RADIUS, and SHADOWS constants
    - Create responsive breakpoint definitions
    - _Requirements: R6_

  - [~] 1.3 Create utility functions
    - Implement safe area calculation for iOS/Android
    - Create currency formatting utilities for MRU
    - Add translation support functions (English/French)
    - _Requirements: R3, R5_

- [ ] 2. Implement EarningsCard component with MRU display
  - [~] 2.1 Create DailyEarningsCard component
    - Implement component structure with YALA styling
    - Add earnings display in MRU currency format
    - Include last updated timestamp
    - _Requirements: R3_

  - [~] 2.2 Add translation support
    - Implement English translations: "Daily Earnings", "Updated"
    - Implement French translations: "Revenus du jour", "Mis à jour"
    - Add language detection and switching
    - _Requirements: R3_

  - [~] 2.3 Implement API integration
    - Connect to `/api/earnings/today/` endpoint
    - Set up polling (30 seconds) for earnings updates
    - Implement WebSocket connection for real-time updates
    - _Requirements: R3_

  - [ ]* 2.4 Write unit tests for DailyEarningsCard
    - Test MRU currency display
    - Test language switching (English/French)
    - Test API integration and loading states
    - _Requirements: R3_

- [ ] 3. Implement GoOnlineButton component for Driver and Delivery apps
  - [~] 3.1 Create GoOnlineButton base component
    - Implement large green button (#006233) with YALA styling
    - Add loading state handling
    - Implement press handler with status toggle
    - _Requirements: R1_

  - [~] 3.2 Add app-specific icons
    - Implement steering wheel icon for Driver app
    - Implement delivery box icon for Delivery app
    - Add icon size and positioning
    - _Requirements: R1_

  - [~] 3.3 Implement position and safe area handling
    - Position button at bottom within safe area
    - Calculate thumb zone positioning for accessibility
    - Handle iOS vs Android safe area differences
    - _Requirements: R5_

  - [ ]* 3.4 Write unit tests for GoOnlineButton
    - Test button press behavior
    - Test icon display for each app type
    - Test loading states
    - _Requirements: R1_

- [ ] 4. Implement OnlineIndicator component
  - [~] 4.1 Create OnlineIndicatorBadge component
    - Implement compact badge with "ONLINE" text in green (#006233)
    - Add pulsing indicator dot for visual feedback
    - Position badge near top navigation area
    - _Requirements: R2_

  - [~] 4.2 Implement visibility logic
    - Hide badge when status is offline or busy
    - Show badge only when status is online
    - Connect to status state management
    - _Requirements: R2_

  - [ ]* 4.3 Write unit tests for OnlineIndicatorBadge
    - Test visibility based on status
    - Test badge positioning
    - Test visual feedback indicators
    - _Requirements: R2_

- [ ] 5. Implement StatusPanel component (compact expandable bottom sheet)
  - [~] 5.1 Create BottomSheetTrigger component
    - Implement compact trigger with "Expand Panel" text
    - Add chevron indicator for expand/collapse state
    - Implement tap handler to toggle expansion
    - _Requirements: R4_

  - [~] 5.2 Create BottomSheetContent component
    - Implement tab navigation (GPS, Dispatch, Security, Earnings)
    - Create content areas for each tab
    - Add slide-up animation for expansion
    - _Requirements: R4_

  - [~] 5.3 Integrate platform-specific bottom sheet behavior
    - iOS: Pull-down gesture and safe area avoiding home indicator
    - Android: System sheet animation and navigation bar gap
    - Handle different platform behaviors
    - _Requirements: R5_

  - [ ]* 5.4 Write unit tests for bottom sheet components
    - Test expansion/collapse behavior
    - Test tab navigation
    - Test platform-specific positioning
    - _Requirements: R4_

- [ ] 6. Implement mobile layout with safe areas
  - [~] 6.1 Create main layout container
    - Implement SafeAreaView wrapper for both platforms
    - Add layout structure: TopSection, MainContent, BottomSheet
    - Handle status bar and bottom navigation safe areas
    - _Requirements: R5_

  - [~] 6.2 Implement responsive layout
    - Define breakpoints for phone, phablet, tablet
    - Adjust spacing and sizing for different screen sizes
    - Test on various device sizes
    - _Requirements: R5_

  - [~] 6.3 Add accessibility considerations
    - Ensure 44x44pt minimum touch targets
    - Implement screen reader labels for all interactive elements
    - Add semantic hierarchy to layout
    - _Requirements: R7_

  - [ ]* 6.4 Write layout tests
    - Test safe area rendering on iOS/Android
    - Test responsive breakpoints
    - Test accessibility attributes
    - _Requirements: R5_

- [ ] 7. Apply YALA corporate design system
  - [~] 7.1 Implement YALA color palette
    - Primary green (#006233) for all primary actions
    - Secondary gold (#FFC400) for highlights
    - Accent red (#D01C1F) for warnings
    - Apply to all components
    - _Requirements: R6_

  - [~] 7.2 Create component variants for each app type
    - Driver-specific styling (steering wheel theme)
    - Delivery-specific styling (box theme)
    - Maintain consistent brand colors
    - _Requirements: R6_

  - [~] 7.3 Implement animations and transitions
    - Add 300ms bottom sheet expansion animation
    - Implement smooth 60fps transitions
    - Add loading state animations
    - _Requirements: R7_

  - [ ]* 7.4 Write design system tests
    - Test color palette application
    - Test theme variants
    - Test animation performance
    - _Requirements: R6_

- [ ] 8. Integrate components into Driver home screen
  - [~] 8.1 Create DriverHomeRedesign container component
    - Orchestrate all child components
    - Manage state for status, earnings, language
    - Connect to API endpoints
    - _Requirements: R7_

  - [~] 8.2 Integrate components
    - Add DailyEarningsCard to top section
    - Add GoOnlineButton for offline state
    - Add OnlineIndicatorBadge for online state
    - Add BottomSheetPanel at bottom
    - _Requirements: R1, R2, R3, R4, R7_

  - [~] 8.3 Test Driver app functionality
    - Verify all components render correctly
    - Test state transitions (offline → online → busy)
    - Verify API integration
    - _Requirements: R7_

  - [ ]* 8.4 Write integration tests for Driver app
    - Test complete user flow
    - Test state transitions
    - Test multi-language support
    - _Requirements: R7_

- [ ] 9. Integrate components into Delivery home screen
  - [~] 9.1 Create DeliveryHomeRedesign container component
    - Reuse shared components with app type prop
    - Manage state for status, earnings, language
    - Connect to API endpoints
    - _Requirements: R7_

  - [~] 9.2 Integrate components
    - Add DailyEarningsCard to top section
    - Add GoOnlineButton with delivery icon for offline state
    - Add OnlineIndicatorBadge for online state
    - Add BottomSheetPanel at bottom
    - _Requirements: R1, R2, R3, R4, R7_

  - [~] 9.3 Test Delivery app functionality
    - Verify all components render correctly
    - Test state transitions
    - Verify API integration
    - _Requirements: R7_

  - [ ]* 9.4 Write integration tests for Delivery app
    - Test complete user flow
    - Test state transitions
    - Test multi-language support
    - _Requirements: R7_

- [ ] 10. Generate screenshots for review
  - [~] 10.1 Set up screenshot testing framework
    - Install and configure screenshot testing library
    - Create screenshot templates for different states
    - Set up device configuration for various screen sizes
    - _Requirements: R7_

  - [~] 10.2 Generate Driver app screenshots
    - Offline state with GO ONLINE button
    - Online state with online indicator
    - Bottom sheet expanded and collapsed
    - Different languages (English/French)
    - Different device sizes
    - _Requirements: R7_

  - [~] 10.3 Generate Delivery app screenshots
    - Offline state with GO ONLINE button
    - Online state with online indicator
    - Bottom sheet expanded and collapsed
    - Different languages (English/French)
    - Different device sizes
    - _Requirements: R7_

  - [~] 10.4 Review and document screenshots
    - Create screenshot comparison baseline
    - Document any visual regressions
    - Create review documentation
    - _Requirements: R7_

- [ ] 11. Final checkpoint - ensure all tests pass
  - [~] 11.1 Run all unit tests
    - Execute tests for all components
    - Fix any failing tests
    - Ensure 80%+ code coverage
    - _Requirements: R7_

  - [~] 11.2 Run all integration tests
    - Execute end-to-end tests
    - Test complete user flows
    - Verify state transitions
    - _Requirements: R7_

  - [~] 11.3 Manual testing checklist
    - Test on multiple device sizes
    - Verify safe area implementation
    - Check accessibility compliance
    - Verify design system application
    - _Requirements: R5, R6, R7_

  - [~] 11.4 Performance verification
    - Verify < 2 second initial load
    - Check screen transitions < 300ms
    - Confirm memory usage < 150MB
    - _Requirements: R7_

  - [~] 11.5 Final build and deployment readiness
    - Create release build for testing
    - Verify all components work in production
    - Prepare deployment documentation
    - _Requirements: R7_

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Unit tests validate specific examples and edge cases
- Integration tests validate end-to-end user flows
- Performance requirements ensure smooth user experience

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 1, "tasks": ["2.1", "3.1", "4.1", "5.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.2", "4.2", "5.2"] },
    { "id": 3, "tasks": ["2.4", "3.3", "3.4", "4.3", "5.3"] },
    { "id": 4, "tasks": ["5.4", "6.1", "6.2"] },
    { "id": 5, "tasks": ["6.3", "7.1", "8.1", "9.1"] },
    { "id": 6, "tasks": ["7.2", "7.3", "8.2", "9.2"] },
    { "id": 7, "tasks": ["7.4", "8.3", "9.3", "10.1"] },
    { "id": 8, "tasks": ["10.2", "10.3"] },
    { "id": 9, "tasks": ["10.4", "11.1", "11.2"] },
    { "id": 10, "tasks": ["11.3", "11.4"] },
    { "id": 11, "tasks": ["11.5"] }
  ]
}
```