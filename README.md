# Personal Tracker

A private, production-grade personal productivity suite built on a zero-cost stack, sideloaded directly to Android without Play Store publishing.

## Architecture & Documentation

- **Docs Home:** [docs/README.md](docs/README.md)
- **System Architecture:** [docs/arch/README.md](docs/arch/README.md)
- **Decision Records (ADRs):** [docs/adr/README.md](docs/adr/README.md)
- **Book of Work:** [docs/book-of-work.md](docs/book-of-work.md) · [docs/bow/README.md](docs/bow/README.md)
- **Design System:** [docs/design/README.md](docs/design/README.md)
- **Runbooks:** [docs/runbooks/README.md](docs/runbooks/README.md)
- **Templates:** [docs/templates/README.md](docs/templates/README.md)

## Applications

| App           | Stack                                    | Purpose                                                                    |
| :------------ | :--------------------------------------- | :------------------------------------------------------------------------- |
| `apps/mobile` | React Native, Expo, TypeScript, React Native Firebase | Personal Android client (Expense Tracker, future Gmail & Calendar modules) |
| `apps/api`    | .NET Web API _(Planned)_                 | Clean Architecture backend for heavy integrations & AI orchestration       |

## Quickstart

1. Install Node.js LTS, `pnpm`, `gh`, `gitleaks`, `eas-cli`, `firebase-tools` (emulator), a JDK (for the Firestore emulator), and Android Platform-Tools (`adb`).
2. Copy `apps/mobile/.env.example` to `apps/mobile/.env` and fill in local credentials; place `google-services.json` in `apps/mobile/` (both git-ignored).
3. Run `pnpm install` at the repository root, then `pnpm verify`.
4. See [docs/runbooks/apk-build-sideload.md](docs/runbooks/apk-build-sideload.md) to generate and install the APK.
