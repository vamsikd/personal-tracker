# React & Component Composition Guidelines (`apps/mobile`)

Practical engineering standards for building consistent, reusable React Native UI across every feature module in `personal-tracker`. Visual tokens and UX rules live in [docs/design/00-design-system.md](../../../../docs/design/00-design-system.md); layering boundaries live in [00-mobile-architecture.md](./00-mobile-architecture.md).

---

## 1. Three-Tier Component Hierarchy

Every component belongs to exactly one tier—never mix tiers or bypass a lower tier with ad-hoc inline styling:

| Tier | Location | Owns | Allowed Imports |
| :--- | :--- | :--- | :--- |
| **1. UI Primitives** | `src/components/ui/` | Stateless design-system building blocks (`Text`, `AmountText`, `Button`, `Card`, `SectionCard`, `BottomSheet`, `FloatingActionButton`, `SwipeableRow`, `ScreenHeader`, `ListRow`, `ProfileRow`, `Avatar`, `BrandMark`, `Badge`, `InfoTip`, `Toggle`, `SegmentedControl`, `TabBar`, `TextField`, `Separator`) | `ui/`, `core/theme`, `core/utils` |
| **2. App Shell & Feedback** | `src/components/shell/`, `src/components/feedback/` | Cross-module chrome (`ModuleShell`, `AppTopBar`, `AppDrawer`, `ModuleTabIcon`) and standard states (`EmptyState`, `ErrorBanner`, `ConfirmDialog`, `CardSkeleton`) | `ui/`, `shell/`, `feedback/`, `core/` |
| **3. Feature Components & Thin Routes** | `src/modules/<mod>/ui/`, `app/` | Domain-specific compositions (e.g., `ExpenseRow`, `MonthlySummaryCard`) and thin Expo Router route entrypoints | `ui/`, `shell/`, `feedback/`, own `modules/<mod>/`, `core/` |

---

## 2. SOLID & DRY Principles for React Native

- **Single Responsibility (S):** Each component owns one concern. Keep presentational primitives (`AppTopBar`, `ProfileRow`, `SegmentedControl`) free of data fetching, auth, or business logic—pass resolved props and callbacks in, and keep orchestration in hooks/shells (`ModuleShell`, `useAccess`).
- **Open/Closed via Registries & Slots (O):** Add new modules or screen actions without editing existing shells. Register modules once in `REGISTERED_MODULES` (driving `AppDrawer` and `Family & Access` icons/titles dynamically), and extend layouts via composable slots (`rightSlot`, `leftIcon`, `rightIcon`, `topBarRightSlot`, `children`) rather than stacking boolean flags.
- **Liskov Substitutability (L):** UI wrappers around React Native primitives (`Text`, `Button`, `Card`, `TextField`) extend native prop contracts (`RNTextProps`, `PressableProps`, `ViewProps`, `TextInputProps`) and forward rest props (`...props`) so callers can treat them as drop-in replacements.
- **Interface Segregation (I):** Keep prop interfaces narrow and purpose-built—pass only the fields a component renders (e.g., `ProfileRow` takes `{ name, email, badgeLabel }`, never an entire `AuthUser` or Firestore `MemberDoc`).
- **Dependency Inversion (D):** UI and hooks depend on domain/repository interfaces (`src/core/di/`, `src/core/access/`, `src/core/auth/`)—never directly on `@react-native-firebase/*` or HTTP clients (mechanically enforced by `eslint.config.mjs`).
- **DRY (Rule of Two):** If the same visual pattern or status mapping (e.g., `ProfileRow`, `resolveWorkspaceMode`, `SectionCard`) appears in two or more places, extract a single source of truth into `src/components/ui/`, `src/components/shell/`, or `src/modules/<mod>/ui/`. Never copy-paste markup, tab configs, or label mappings across screens.
- **Thin routes (`app/`):** Route files wire navigation params, hooks, and declarative configuration (`<ModuleShell ... />`) only—reusable lists, forms, and cards live in `src/`.

---

## 3. Styling & Token Discipline

- **Zero hardcoded colors:** Never write raw hex or `rgba(...)` strings inside screens or components. Consume semantic NativeWind classes (`bg-background`, `bg-card`, `bg-primary-soft`, `border-primary-soft-border`, `text-foreground`, `text-muted-foreground`) or `useTheme().palette` strictly where React Native APIs require a raw color prop (e.g., Lucide `color`, `placeholderTextColor`, Navigation `tabBarStyle`).
- **One role per control:**
  - `Button` (`primary` / `secondary` / `destructive`) = actions only.
  - `InfoTip` (`SectionCard.infoTip`) = multi-line helper explanations (keep form cards compact; avoid inline paragraph walls).
  - `TabBar` (compact text + optional icon + `1.5px` animated underline using `tabActive` / `tabInactive`, matching bottom-tab highlight with no pills or boxes) = standard in-screen section tabs across the app.
  - `SegmentedControl` (`bg-primary-soft` active pill) = 2–4 mutually exclusive form/option choices (e.g., Viewer/Editor, Theme).
  - Bottom tabs = module-specific views only, styled via `ModuleShell` (`tabActive` / `tabInactive`, no pill overlay).
- **Tabular numerals:** Always pass `tabular` on `<Text>` for currency (`₹`), percentages, and aligned dates.
- **Touch targets & truncation:** Interactive rows and buttons must meet the `48×48dp` minimum hit area; list row titles/subtitles use `numberOfLines={1}` so long names/emails truncate cleanly without breaking row geometry.

---

## 4. React 19 & Hook Discipline

- **Strict React Compiler / Hooks compliance:**
  - Never read or write `ref.current` during render (use lazy `useState(() => new Animated.Value(...))` for stable animation values).
  - Never call `setState` synchronously inside `useEffect` (derive state during render or update in async/event callbacks).
  - Avoid unnecessary `useEffect` for derived values—compute them directly during render or via `useMemo` only when referential stability matters.
- **Android SVG quirk:** Never apply CSS/RN `transform: [{ scaleX: -1 }]` directly on a `react-native-svg` icon (Android flips around `(0, 0)` and clips it off-screen); wrap it in a `<View style={{ transform: ... }}>`.
- **Subtle Native Motion Standards:**
  - **Stack push / back:** `animation: 'slide_from_right'` (`220ms`) configured globally on root `<Stack>` so every drill-down screen (`Settings`, `Appearance`, `Invites & Members`, `Module Sharing`, `Module Members`, future detail screens) slides smoothly in from right and back out on return.
  - **In-screen tabs (`TabBar` + `TabContent`):** `220ms` cubic sliding underline indicator paired with `200ms` directional fade + subtle horizontal shift (`useNativeDriver: true`).
  - **Module bottom tabs (`ModuleShell`):** `animation: 'shift'` configured via `useModuleTabScreenOptions()`.
  - **Side drawer (`AppDrawer`):** Native-driver cubic slide-in (`260ms`) and slide-out (`210ms`) synced with backdrop fade.
  - **Dialogs & bottom sheets:** Subtle `fade` for confirmation dialogs (`ConfirmDialog`) and `slide_from_bottom` (`240ms`) for form modals/sheets. Always use `useNativeDriver: true` or native `react-native-screens` transitions—never jarring instant swaps.

---

## 5. Module Authoring Checklist (UI)

Before marking any new screen or module PR complete:
1. All routes use `ModuleShell` (tabbed module) or `ScreenHeader` (pushed stack screen).
2. All inputs use `TextField`, all grouped sections use `SectionCard`, all standard rows use `ListRow` / `ProfileRow`, and all 2–4 option pickers use `SegmentedControl`.
3. All four states are handled (`CardSkeleton` loading, `EmptyState`, `ErrorBanner` + Retry, `ConfirmDialog` for destructive actions).
4. Copy is concise, user-facing, and free of internal IDs (e.g., no `BOW-XX`, no `Firestore`).
5. Verified in **both Dark and Light themes** on device, and `pnpm verify` passes with zero warnings or boundary violations.
