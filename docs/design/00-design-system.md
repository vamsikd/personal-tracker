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
| `accent.soft` | `#1D3354` | `#DBEAFE` | Active pill/chip overlay (distinct from solid CTA fill) |
| `accent.softBorder` | `#3B66A8` | `#93C5FD` | Active pill/chip border |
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

- **Currency:** Indian Rupees (`₹`) with Indian digit grouping (`−₹ 10,000` / `+₹ 5,000.50` — no space between sign and `₹`, non-breaking space between `₹` and digits). Render via **`AmountText`** with tabular numerals: show subtle decimal paise on individual transaction rows, and **whole-rupee rounding** (`round`) with zero decimals on consolidated KPI/dashboard/summary totals.
- **Dates:** `DD MMM YYYY` (e.g., `04 Dec 2026`); group monthly feeds by `MMM YYYY` headers (e.g., `Dec 2026`).

---

## 5. Standard UI States & Feedback

Every module screen must consistently implement four core states:
- **Loading:** Shimmer/skeleton placeholders matching final card layout (avoid jarring blank screens or full-screen spinners on cached refreshes).
- **Empty:** Clear icon + 1-line explanation + single primary CTA button.
- **Error / Offline:** Non-blocking inline banner with a clear **Retry** action (cached read data stays visible underneath).
- **Forms & Destructive Actions:** Inline field validation errors directly below the input; destructive actions (delete, sign-out reset) require an explicit confirmation dialog.

---

## 6. Reusable Component Language (`@/components/ui`)

All screens and feature modules must compose from the shared primitives in `apps/mobile/src/components/ui/` rather than hand-styling ad-hoc layouts, pills, or inputs:

- **`TabBar` + `TabContent`:** Standard in-screen section tabs across the app—compact text + optional leading icon (zero pills or boxes) over a bottom hairline divider (`border-border`), highlighting icon, label, and a `2px` animated sliding underline using `tabActive` / `tabInactive` tokens (`strokeWidth: 2.2 / 1.75`, matching the bottom navigation bar in dark and light mode), paired with `TabContent` directional fade/slide motion.
- **`SegmentedControl`:** Use for 2–4 mutually exclusive options (e.g., Appearance `System | Dark | Light`, Role `Viewer | Editor`, Transaction Type `variant="tiles"`). Recessed `bg-background` pill track + lighter tinted `bg-primary-soft` / `border-primary-soft-border` active pill + leading icon per option. Never use solid `bg-primary` CTA fill on selectors.
- **`Button`:** Reserved for primary, secondary (e.g., bottom-anchored Sign Out), and destructive actions—never option pickers. Supports `size` (`xs` | `sm` | `md`), `loading`, and optional `leftIcon` / `rightIcon` for directional or semantic cues.
- **`AmountText`:** Fintech currency renderer (`sign`, `tone`, `size`, `round`) enforcing `tabular-nums`, Indian grouping, non-breaking space after `₹`, whole-rupee rounding for consolidated totals, and subtle decimal paise for individual rows.
- **`BottomSheet`:** Standard slide-up modal sheet (`rounded-t-3xl`, `20dp` top radius, drag handle, title, scrollable body, optional pinned `footer`) for filters and create/edit forms.
- **`FloatingActionButton`:** Primary thumb-zone circular `+` create CTA anchored bottom-right (`respectSafeArea` on stack screens without a bottom tab bar).
- **`SwipeableRow`:** Directional swipe-to-act row (`leftActions`, `rightActions`, `4px` directional radius, split native-slide + JS height-collapse exit animation) for review queues.
- **`Toggle`:** Standard app-wide boolean switch (`bg-primary` blue track when ON, `bg-muted` + `border-border` when OFF, crisp white round `primaryForeground` thumb in both dark and light themes, `180ms` native-driver slide) used for feature opt-ins (Notifications, SMS Scanning, App Lock).
- **`InfoTip` & `SectionCard.infoTip`:** Move multi-line explanatory helper copy out of card bodies and behind an `Info` icon button (via `InfoTip`, `TextField.infoTip`, or `SectionCard.infoTip`) that opens a clean fade modal card on tap—keeping forms scannable and compact on mobile screens.
- **`SectionCard` & `GroupedSection`:** Use `SectionCard` for cards with an inline icon header + optional `infoTip` + optional count badge (`compact` for directory lists). Use `GroupedSection` for Settings-style grouped lists with a quiet uppercase section label (`11px`, muted) above a `Card` container.
- **`ScreenHeader`:** Standard top bar for both tab and stack screens (`title`, optional `subtitle`, optional 48dp back button, optional `rightSlot` status badge or text-only action link like `Save` / `Delete`).
- **`ListRow`:** Standard 48dp-tall row (`icon`, optional circular `iconContainer`, `title`, `subtitle`, optional `rightSlot` / `showChevron`) inside cards and lists.
- **`TextField`:** Standard labeled form input (`48dp` height, `rounded-lg`, optional inline `infoTip` next to label, inline error text directly below).
- **`Avatar` & `ProfileRow`:** Circular monogram badge (`sm`/`md`/`lg`) displaying the user's first initial inside `bg-primary-soft` / `border-primary-soft-border`, composed into `ProfileRow` (`Avatar` + single-line name & email + optional role/status `Badge`) for Settings, Drawer, and Member lists with zero duplication.
- **`BrandMark` + App Shell (`@/components/shell`):** Compact **`PT`** emblem paired with **`ModuleShell`** (declaratively composes `AppTopBar`, slide-out `AppDrawer`, and module-specific bottom tabs using `tabActive` / `tabInactive` tokens with no pill overlay). See [01-react-component-guidelines.md](../../apps/mobile/docs/arch/01-react-component-guidelines.md) for composition rules.
