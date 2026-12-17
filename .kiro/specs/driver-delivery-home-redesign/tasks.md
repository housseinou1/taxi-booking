# Implementation Plan: Driver-Delivery Home Redesign

## Overview

This implementation plan addresses 7 approved corrections for both YALA Driver and YALA Delivery mobile apps, implementing a modern mobile-first design with YALA corporate branding while preserving all critical functionality.

## Tasks

- [ ] 1. Create shared component infrastructure
  - Create directory structure for shared components
  - Define TypeScript interfaces for all data models
  - Set up component testing framework with Jest
  - _Requirements: 1.1, 1.2, 1.3, 1.4_

- [ ] 2. Implement EarningsCard component
  - [ ] 2.1 Create EarningsCard component with MRU display
    - Implement main card structure with corporate colors (#006233, #FFC400)
    - Add translations support for earnings text (FR/AR/EN)
    - Implement MRU currency display logic (e.g., '540.00 MRU')
    - _Requirements: 3.1, 3.2, 3.3, 3.4_
  
  - [ ]* 2.2 Write unit tests for EarningsCard
    - Test MRU currency formatting for different amounts
    - Test translation text rendering for all languages
    - Test visibility when ONLINE and OFFLINE
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [ ] 3. Implement GoOnlineButton component
  - [ ] 3.1 Create large GoOnlineButton for Driver app
    - Implement green #006233 background
    - Add steering wheel icon
    - Handle Driver app type specifically
    - _Requirements: 1.1, 1.2, 1.3, 8.1_
  
  - [ ] 3.2 Create large GoOnlineButton for Delivery app
    - Implement green #006233 background
    - Add delivery package icon
    - Handle Delivery app type specifically
    - _Requirements: 1.1, 1.2, 1.3, 8.2_
  
  - [ ]* 3.3 Write unit tests for GoOnlineButton
    - Test correct icon display per app type
    - Test button styling and press handling
    - Test visibility toggling (hidden when ONLINE)
    - _Requirements: 1.1, 1.2, 1.3_

- [ ] 4. Implement OnlineIndicator component
  - [ ] 4.1 Create compact ONLINE indicator
    - Implement compact pill design with green #006233
    - Add online status indicator (pulsing dot animation)
    - Hide large buttons when online
    - _Requirements: 2.1, 2.2, 2.3_
  
  - [ ]* 4.2 Write unit tests for OnlineIndicator
    - Test ONLINE state display
    - Test OFFLINE state display
    - Test visibility toggling logic
    - _Requirements: 2.1, 2.2, 2.3_

- [ ] 5. Implement StatusPanel component
  - [ ] 5.1 Create compact expandable bottom sheet
    - Replace excessive white panel design with compact version
    - Implement expand/collapse functionality with animation
    - Add safe area constraints (respect iOS/Android bars)
    - _Requirements: 4.1, 4.2, 4.3, 5.1_
  
  - [ ]* 5.2 Write unit tests for StatusPanel
    - Test expand/collapse animation
    - Test content rendering for active/inactive states
    - Test safe area implementation
    - _Requirements: 4.1, 4.2, 4.3_

- [ ] 6. Implement mobile layout with safe areas
  - [ ] 6.1 Create responsive layout component
    - Respect iOS safe areas (20px top, 34px bottom)
    - Respect Android system bars (24px top, 24px bottom)
    - Implement proper spacing and padding
    - Handle different screen sizes (iPhone SE, iPhone X+, iPad)
    - _Requirements: 5.1, 5.2, 5.3, 5.4_
  
  - [ ]* 6.2 Write responsive layout tests
    - Test various device sizes and orientations
    - Test safe area padding compliance
    - Test no overlapping with system UI
    - _Requirements: 5.1, 5.2, 5.3_

- [ ] 7. Apply YALA corporate design system
  - [ ] 7.1 Update color palette in theme
    - Green #006233 for primary actions
    - Gold #FFC400 for highlights
    - Red #D01C1F for warnings/alerts
    - White #FFFFFF for text on dark backgrounds
    - _Requirements: 6.1, 6.2, 6.3, 6.4_
  
  - [ ] 7.2 Create design token file
    - Define all corporate colors
    - Define spacing tokens
    - Define typography tokens
    - Document color and usage guidelines
    - _Requirements: 6.1, 6.2, 6.3, 6.4_
  
  - [ ]* 7.3 Write visual regression tests
    - Test color application across components
    - Verify corporate design compliance
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [ ] 8. Integrate components and update Driver home screen
  - [ ] 8.1 Update Driver home screen layout
    - Integrate EarningsCard at top center
    - Integrate GoOnlineButton at bottom (shown when OFFLINE)
    - Integrate OnlineIndicator at bottom (shown when ONLINE)
    - Update StatusPanel to compact design
    - Ensure map expands when bottom panel collapsed
    - _Requirements: 1.1, 1.2, 2.1, 2.2, 3.1, 3.2, 4.1, 4.2, 5.1, 5.2, 5.3_
  
  - [ ] 8.2 Connect Driver home screen to state management
    - Connect to driver status API
    - Connect to earnings API
    - Implement toggle availability logic
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7_
  
  - [ ]* 8.3 Write integration tests for Driver app
    - Test ONLINE state transition
    - Test OFFLINE state transition
    - Test all functionality preserved
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7_

- [ ] 9. Integrate components and update Delivery home screen
  - [ ] 9.1 Update Delivery home screen layout
    - Integrate EarningsCard at top center
    - Integrate GoOnlineButton at bottom (shown when OFFLINE)
    - Integrate OnlineIndicator at bottom (shown when ONLINE)
    - Update StatusPanel to compact design
    - Ensure map expands when bottom panel collapsed
    - _Requirements: 1.1, 1.2, 2.1, 2.2, 3.1, 3.2, 4.1, 4.2, 5.1, 5.2, 5.3_
  
  - [ ] 9.2 Connect Delivery home screen to state management
    - Connect to courier status API
    - Connect to earnings API
    - Implement toggle availability logic
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7_
  
  - [ ]* 9.3 Write integration tests for Delivery app
    - Test ONLINE state transition
    - Test OFFLINE state transition
    - Test all functionality preserved
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7_

- [ ] 10. Generate screenshots for review
  - [ ] 10.1 Create screenshots for YALA Driver - OFFLINE state
    - Test on Android: GO ONLINE button visible
    - Test on iOS: GO ONLINE button visible
    - Take screenshots of both states
    - _Requirements: 10.1, 10.2_
  
  - [ ] 10.2 Create screenshots for YALA Driver - ONLINE state
    - Test on Android: ONLINE indicator visible, large button hidden
    - Test on iOS: ONLINE indicator visible, large button hidden
    - Take screenshots of both states
    - _Requirements: 10.1, 10.2_
  
  - [ ] 10.3 Create screenshots for YALA Delivery - OFFLINE state
    - Test on Android: GO ONLINE button visible
    - Test on iOS: GO ONLINE button visible
    - Take screenshots of both states
    - _Requirements: 10.1, 10.2_
  
  - [ ] 10.4 Create screenshots for YALA Delivery - ONLINE state
    - Test on Android: ONLINE indicator visible, large button hidden
    - Test on iOS: ONLINE indicator visible, large button hidden
    - Take screenshots of both states
    - _Requirements: 10.1, 10.2_
  
  - [ ] 10.5 Create screenshots for Earnings card display
    - Verify earnings card shows correct daily earnings
    - Verify earnings visible when ONLINE and OFFLINE
    - Verify translations (FR/AR/EN)
    - _Requirements: 3.1, 3.2, 3.3, 3.4_
  
  - [ ] 10.6 Create screenshots for bottom panel
    - Verify compact design (no excessive whitespace)
    - Verify expandable functionality works
    - _Requirements: 4.1, 4.2, 4.3_

- [ ] 11. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Unit tests validate specific examples and edge cases
- Integration tests validate state transitions and component interactions
- Screenshots provide visual verification of implementation
- App-specific implementations (Driver vs Delivery) use appropriate icons and terminology

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "3.2", "4.1", "5.1", "6.1", "7.1", "7.2"] },
    { "id": 2, "tasks": ["2.2", "3.3", "4.2", "5.2", "6.2", "7.3", "8.1", "9.1"] },
    { "id": 3, "tasks": ["8.2", "9.2", "8.3", "9.3"] },
    { "id": 4, "tasks": ["10.1", "10.2", "10.3", "10.4", "10.5", "10.6"] }
  ]
}
```