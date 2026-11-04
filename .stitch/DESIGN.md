---
name: "Game Plans Light"
colors:
  background: "#F6F7FB"
  on-background: "#182230"
  surface: "#FFFFFF"
  on-surface: "#182230"
  on-surface-variant: "#667085"
  surface-container-low: "#EEF1F6"
  primary: "#4F46E5"
  on-primary: "#FFFFFF"
  primary-container: "#EEF2FF"
  on-primary-container: "#3730A3"
  secondary: "#166534"
  secondary-container: "#ECFDF3"
  on-secondary-container: "#166534"
  tertiary: "#92400E"
  tertiary-container: "#FFF8E6"
  on-tertiary-container: "#92400E"
  error: "#B42318"
  error-container: "#FEF3F2"
  on-error-container: "#B42318"
  outline: "#7C8798"
  outline-variant: "#E2E6EE"
typography:
  page-title:
    fontFamily: "Noto Sans KR"
    fontSize: "28px"
    fontWeight: "700"
    lineHeight: "36px"
  section-title:
    fontFamily: "Noto Sans KR"
    fontSize: "20px"
    fontWeight: "700"
    lineHeight: "28px"
  body:
    fontFamily: "Noto Sans KR"
    fontSize: "16px"
    fontWeight: "400"
    lineHeight: "24px"
  support:
    fontFamily: "Noto Sans KR"
    fontSize: "14px"
    fontWeight: "400"
    lineHeight: "20px"
  label:
    fontFamily: "Noto Sans KR"
    fontSize: "12px"
    fontWeight: "500"
    lineHeight: "18px"
rounded:
  control: "12px"
  card: "16px"
  overlay: "20px"
  full: "9999px"
spacing:
  unit: "4px"
  small: "8px"
  medium: "12px"
  card: "16px"
  gutter-mobile: "20px"
  section: "24px"
  large: "32px"
  xlarge: "48px"
---

# Design System: Game Plans Light

<!-- Generated from DESIGN.md; do not edit. -->

## 1. Visual Theme & Atmosphere

A light, calm Korean-first scheduling tool for invited friends. Clear information hierarchy, compact game imagery, restrained surfaces, confident primary actions. A small group utility, with game art providing personality. Use fictional profiles in mockups. Working title: 게임 약속.

## 2. Color Palette & Roles

Use the named colors in the frontmatter for their semantic roles.

Status colors always accompany literal labels. Selection means an editable personal draft; common availability is a computed read-only highlight. Confirmation requires text, not green alone. Do not place muted text on a colored fill without checking contrast.

## 3. Typography Rules

Use Noto Sans KR for Korean and Latin, with system sans-serif fallbacks. Page title 28px/36px weight 700; section title 20px/28px weight 700; body and controls 16px/24px weight 400 or 500; support text 14px/20px; labels 12px/18px only for secondary badges. Numeric times use tabular figures. Do not shrink primary content to fit long game names.

## 4. Component Stylings

Buttons have 12px rounded corners, 48px normal height, 44px compact touch target, and one leading icon at most. Primary uses primary/primary-foreground; secondary is outlined; destructive is reserved for actual cancellation. Pending, disabled and loading must remain distinct.

Cards use surface, 16px corners, 16px internal space and a quiet border. Sheets/dialogs use 20px corners and a subtle shadow. Inputs have persistent labels, 48px height, control-border, and visible focus. Badges are compact pills with a readable status label. Avatar groups include names in expanded detail. Use a consistent outline icon family and text on essential actions.

Reusable product pieces: PartyCard, PartyStatusPair, ScheduleSummary, ParticipantStack, ResponseProgress, DeadlineNotice, TaskCard, ActionBar. Keep their structure and status labels consistent on every screen.

## 5. Layout Principles

Use a 4px rhythm: 4/8/12/16/24/32/48px. Mobile gutters 20px; card gaps 16px; section gaps 24px. Start from 390px mobile width and support 360–430px without horizontal page scrolling. Desktop content max-width 1200px, with two-column detail when space permits. Content pages use bottom navigation; focused input/approval uses back navigation and a bottom action area, never stacked navigation plus action bars. Reserve space for sticky actions and device safe areas. Motion is brief and optional; reduced-motion disables movement.
