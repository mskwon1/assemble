---
name: "Game Plans Night Club"
colors:
  background: "#1E1F22"
  on-background: "#F2F3F5"
  surface: "#2B2D31"
  on-surface: "#F2F3F5"
  on-surface-variant: "#B5BAC1"
  surface-container-low: "#35373C"
  primary: "#5966F3"
  on-primary: "#FFFFFF"
  primary-container: "#353965"
  on-primary-container: "#C9CEFF"
  secondary: "#8BD9AB"
  secondary-container: "#223D32"
  on-secondary-container: "#8BD9AB"
  tertiary: "#F4C781"
  tertiary-container: "#493823"
  on-tertiary-container: "#F4C781"
  error: "#F4A1AE"
  on-error: "#251419"
  error-container: "#4A2933"
  on-error-container: "#F4A1AE"
  outline: "#80848E"
  outline-variant: "#41434A"
typography:
  page-title:
    fontFamily: "Noto Sans KR"
    fontSize: "32px"
    fontWeight: "700"
    lineHeight: "44px"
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
  control: "14px"
  card: "24px"
  overlay: "28px"
  full: "9999px"
spacing:
  unit: "4px"
  small: "8px"
  medium: "12px"
  compact: "16px"
  gutter-mobile: "20px"
  card: "24px"
  section: "32px"
  large: "48px"
  xlarge: "64px"
---

# Design System: Game Plans Night Club

<!-- Generated from DESIGN.md; do not edit. -->

## 1. Visual Theme & Atmosphere

A cozy, softly playful Korean-first scheduling space for invited gaming friends, inspired by Discord dark surfaces. Charcoal canvas, slightly lighter cards, blue-violet primary actions, mint and amber status accents, generously rounded cards, quiet borders, and small friendly game symbols. Clear readable hierarchy and compact game art. No large marketing hero, glass effects, gradients, invented metrics or decorative controls. Use fictional profiles in mockups. Service name: 어셈블.

## 2. Color Palette & Roles

기본 다크 테마와 선택형 라이트 테마를 제공한다. 라이트는 밝은 회색 페이지에 흰 카드, 짙은 회색 글자와 블루 바이올렛 주 동작을 사용한다. 회원은 프로필 메뉴, 비회원은 초대·로그인 화면에서 변경한다. 브라우저가 저장한 선택을 서버에서 첫 화면에 적용한다. [Discord 화면 설정](https://support.discord.com/hc/en-us/articles/207260127)

| CSS token | Dark | Light | Role |
| --- | --- | --- | --- |
| background | #1E1F22 | #F2F3F5 | Charcoal page canvas |
| surface | #2B2D31 | #FFFFFF | Cards, fields and calendar |
| surface-muted | #35373C | #E8EBF0 | Secondary surfaces and quiet controls |
| foreground | #F2F3F5 | #24262C | Main Korean text and headings |
| muted-foreground | #B5BAC1 | #4E5562 | Supporting readable text |
| border | #41434A | #CFD3DB | Decorative dividers and card edges |
| control-border | #80848E | #747B89 | Visible input and control boundaries |
| primary | #5966F3 | #4752C4 | Primary actions |
| primary-hover | #4752C4 | #39429E | Primary hover and pressed emphasis |
| primary-foreground | #FFFFFF | #FFFFFF | Text on primary actions |
| selection | #353965 | #E2E5FF | Personal availability block fill |
| selection-foreground | #C9CEFF | #353E96 | Personal availability text, links and focus |
| success | #8BD9AB | #166347 | Confirmed and common-window text |
| success-soft | #223D32 | #DDF3E8 | Confirmed and common-window fill |
| warning | #F4C781 | #784600 | Pending response or deadline text |
| warning-soft | #493823 | #FFF0CD | Pending response surface |
| destructive | #F4A1AE | #A42843 | Cancellation or submission failure text and button fill |
| destructive-soft | #4A2933 | #FCE6EB | Failure surface |
| destructive-foreground | #251419 | #FFFFFF | Text on destructive actions |

Status colors always accompany literal labels. Selection means an editable personal draft; common availability is a computed read-only highlight. Confirmation requires text, not green alone. Do not place muted text on a colored fill without checking contrast.

## 3. Typography Rules

Use Noto Sans KR for Korean and Latin, with system sans-serif fallbacks. Page title 32px/44px weight 700 (28px/36px on small screens); section title 20px/28px weight 700; body and controls 16px/24px weight 400 or 500; support text 14px/20px; labels 12px/18px only for secondary badges. Numeric times use tabular figures. Do not shrink primary content to fit long game names.

## 4. Component Stylings

Buttons have 14px rounded corners, 48px normal height, 44px compact touch target, and one leading icon at most. Primary uses primary/primary-foreground; secondary is outlined; destructive uses destructive/destructive-foreground and is reserved for actual cancellation. Native inputs use color-scheme: dark; focus uses the light selection-foreground token. Pending, disabled and loading must remain distinct.

Cards use surface against a darker canvas, 24px corners, 24px internal space (20px on mobile), a quiet border and a restrained dark shadow. Sheets/dialogs use 28px corners and a soft shadow. Inputs have persistent labels, 48px height, control-border, and visible focus. Badges are compact pills with a readable status label. Avatar groups include names in expanded detail. Use a consistent outline icon family and text on essential actions.

Reusable product pieces: PartyCard, PartyStatusPair, ScheduleSummary, ParticipantStack, ResponseProgress, DeadlineNotice, TaskCard, ActionBar. Keep their structure and status labels consistent on every screen.

## 5. Layout Principles

Use a 4px rhythm: 4/8/12/16/20/24/32/48/64px. Related items use 8px, small groups 12px, fields 16px, card padding/gaps 24px, sections 32px and desktop page edges 48px. Mobile gutters and card padding are 20px; mobile card gaps 16px. Start from 390px mobile width and support 360–430px without horizontal page scrolling. Desktop content max-width 1120px; use a narrower 720–800px reading width for single forms/settings/long detail flows instead of stretching controls across the page. Recruitment uses two balanced columns when space permits. Content pages use one top bar with the brand, three labeled navigation icons and a profile disclosure. Focused input and approval pages pair a back link with the profile disclosure and reserve the bottom action area for the task. Reserve space for sticky actions and device safe areas. Motion is brief and optional; reduced-motion disables movement.
