---
trigger: glob
globs: "apps/mobile/app/**, apps/mobile/src/**, apps/mobile/modules/**/android/**, apps/mobile/plugins/**"
description: Load canonical mobile architecture, React component, design system, and Kotlin Android guidelines before editing mobile code.
---

# Mobile Coding Standards Pointer

Before writing or modifying files in `apps/mobile/`, read the applicable canonical docs:

- **Always:** [apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md)
- **App / UI / Hooks / Repos (`app/**`, `src/**`):** [00-mobile-architecture.md](../../apps/mobile/docs/arch/00-mobile-architecture.md), [01-react-component-guidelines.md](../../apps/mobile/docs/arch/01-react-component-guidelines.md), [00-design-system.md](../../docs/design/00-design-system.md)
- **Android Native / Plugins (`modules/**/android/**`, `plugins/**`):** [02-kotlin-android-guidelines.md](../../apps/mobile/docs/arch/02-kotlin-android-guidelines.md)
- **Security & Rules:** [01-security-model.md](../../docs/arch/01-security-model.md)
