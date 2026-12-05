# Design System & Mobile UX Standards

Shared visual language and mobile ergonomics for `personal-tracker`. This document stays strictly at the **UI/UX design level**—framework and library choices live in `ADR-0002`, and the token → CSS variable → Tailwind class mapping lives in [apps/mobile/docs/arch/00-mobile-architecture.md §5](../../apps/mobile/docs/arch/00-mobile-architecture.md).

---

## 1. Theme Strategy (Dark Default + Light Toggle)

- **Default Theme:** Dark mode (OLED-friendly, high contrast, low glare).
- **Theme Switching:** Settings provides a 3-way preference: **Dark (default)**, **Light**, and **System**.
- **Rule:** Components must consume **semantic tokens** below—never hardcode hex values inside screens.

| Semantic Token | Dark Mode (Default) | Light Mode | Usage |
| :------------- | :------------------ | :--------- | :---- |
| `bg.canvas` | `#0B0F14` | `#F8FAFC` | Screen background |
| `bg.surface` | `#141A23` | `#FFFFFF` | Cards, sheets, bottom nav |
| `bg.elevated` | `#1C2430` | `#F1F5F9` | Inputs, secondary chips, pressed states |
| `border.subtle` | `#242E3D` | `#E2E8F0` | Dividers, card & input borders |
| `text.primary` | `#F8FAFC` | `#0F172A` | Headings, primary values, body copy |
| `text.muted` | `#94A3B8` | `#475569` | Captions, metadata, placeholders |
| `accent.primary` | `#3B82F6` | `#2563EB` | Primary actions, active tab, focus ring |
| `status.positive` | `#22C55E` | `#16A34A` | Income, gains, success feedback |
| `status.negative` | `#EF4444` | `#DC2626` | Expenses, losses, destructive actions, errors |
| `status.warning` | `#F59E0B` | `#D97706` | Pending states, budget warnings, offline banner |

---

## 2. Typography & Numeric Readability

- **Font Family:** System sans-serif (Android `Roboto` default) for zero bundle overhead and crisp native rendering.
- **Scale:**
  - **Display / Hero KPI:** `28–32sp` SemiBold (monthly totals, portfolio balance)
  - **Screen Title:** `22sp` SemiBold
  - **Section Heading:** `16–18sp` Medium
  - **Body:** `15–16sp` Regular (avoid tiny desktop sizes below `13sp`)
  - **Caption / Metadata:** `12–13sp` Regular (`text.muted`)
- **Tabular Figures (`tabular-nums`):** Mandatory on all currency (`₹`), percentages, and dates in lists/tables so columns align cleanly.

---

## 3. Spacing, Radius & Mobile Ergonomics

- **Spacing Scale:** Strict 4pt grid (`4, 8, 12, 16, 24, 32`). Standard screen horizontal padding: `16dp`; card internal padding: `16dp`; vertical gap between cards: `12dp`.
- **Corner Radius:** `8dp` for inputs/chips, `12dp` for cards/buttons, `20dp` for bottom sheets/modals, `9999dp` for pills and FABs.
- **Touch Targets:** Minimum **`48×48dp`** hit area for every interactive control (buttons, icon taps, list row actions, switches).
- **Safe Areas:** Always respect Android status bar, camera cutout, and bottom navigation/gesture bar insets.
- **Thumb-Zone Navigation:** Place primary module navigation in a **bottom tab bar** (max 4–5 tabs) and frequent create actions (e.g., `+ Add`) in the lower half of the screen rather than the top corners.
- **Keyboard Handling:** Form screens must scroll and shift smoothly so active inputs and submit buttons are never obscured by the Android soft keyboard.

---

## 4. Localization & Display Formatting

- **Currency:** Indian Rupees (`₹`) with Indian digit grouping (`₹1,24,500.00`). Omit `.00` only in compact summary chips if space-constrained; show exact paise in transaction details.
- **Dates:** `DD MMM YYYY` (e.g., `04 Dec 2026`); group monthly feeds by `MMM YYYY` headers (e.g., `Dec 2026`).

---

## 5. Standard UI States & Feedback

Every module screen must consistently implement four core states:
- **Loading:** Shimmer/skeleton placeholders matching final card layout (avoid jarring blank screens or full-screen spinners on cached refreshes).
- **Empty:** Clear icon + 1-line explanation + single primary CTA button.
- **Error / Offline:** Non-blocking inline banner with a clear **Retry** action (cached read data stays visible underneath).
- **Forms & Destructive Actions:** Inline field validation errors directly below the input; destructive actions (delete, sign-out reset) require an explicit confirmation dialog.
