---
trigger: glob
globs: "apps/api/**, apps/services/**"
description: Load canonical .NET API guidelines and security model before editing .NET backend code.
---

# .NET Backend Standards Pointer

Before writing or modifying files in `apps/api/` or `apps/services/`, read the applicable canonical docs:

- **Nearest app/service constitution:** `apps/api/AGENTS.md` or `apps/services/<name>/AGENTS.md`
- **.NET architecture & conventions:** [02-dotnet-api-guidelines.md](../../docs/arch/02-dotnet-api-guidelines.md)
- **Security & zero-PII/secret boundaries:** [01-security-model.md](../../docs/arch/01-security-model.md)
