# Canonical Standards Map

Single routing table mapping repository file scopes to their canonical engineering docs. Load every matching doc that exists **before writing code** (shift-left), and verify the final diff against the same docs during the Pre-Commit Review Gate.

| File Scope | Canonical Standards Docs |
| :--- | :--- |
| All changes (always) | [AGENTS.md](../../AGENTS.md), [01-security-model.md](../../docs/arch/01-security-model.md) |
| `apps/mobile/app/**`, `apps/mobile/src/**` | [apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md), [00-mobile-architecture.md](../../apps/mobile/docs/arch/00-mobile-architecture.md), [01-react-component-guidelines.md](../../apps/mobile/docs/arch/01-react-component-guidelines.md), [00-design-system.md](../../docs/design/00-design-system.md) |
| `apps/mobile/modules/**/android/**`, `apps/mobile/plugins/**` | [apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md), [02-kotlin-android-guidelines.md](../../apps/mobile/docs/arch/02-kotlin-android-guidelines.md) |
| `apps/mobile/firestore.rules`, `apps/mobile/tests/rules/**` | [01-security-model.md](../../docs/arch/01-security-model.md) |
| `apps/api/**`, `apps/services/**` | Nearest `AGENTS.md`, [02-dotnet-api-guidelines.md](../../docs/arch/02-dotnet-api-guidelines.md) |
| Any other module/app | Nearest `AGENTS.md` and `docs/arch/*.md` in that scope |
