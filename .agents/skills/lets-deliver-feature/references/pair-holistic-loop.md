# Collaborative Holistic Build Loop (Pair & Driver Mode)

Sibling implementation procedure used by [lets-deliver-feature](../SKILL.md) during Story implementation (replaces single-shot coding in [02-story-branch-and-pr.md](../../../shared/delivery/02-story-branch-and-pr.md) Step 3).

## Part 1 — Holistic Story Kickoff (Before Writing Any Code)

Before creating or editing files for Story `#S`, read the matching canonical docs from [standards-map.md](../../../shared/standards-map.md) for the files `#S` will touch (**shift-left standards**), then present a crisp kickoff covering four items and wait for user approval:

1. **Purpose & Intent (*The Why*):**
   - What real problem or failure mode forces this story/layer to exist.
   - What breaks, leaks, or becomes brittle if it is skipped or placed in the wrong layer.
2. **End-to-End System & Control Flow:**
   - A concise ASCII or Mermaid diagram showing how runtime control and dependencies move across system boundaries (e.g., `Client -> Host -> Middleware -> Auth -> Controller -> Application -> Domain -> Infrastructure -> Data/External SDK`).
3. **Slice Breakdown:**
   - Partition the story into small, reviewable **3–6 file vertical slices** in dependency order.
   - Keep each slice cohesive enough to build, explain, and verify in one turn.
4. **Working Mode (Switchable per Slice):**
   - **Pair Mode *(default)*:** The AI builds one thin slice, then walks through the key design choices, wiring, and control flow.
   - **Driver Mode:** The AI provides exact CLI commands and concise file specifications; the user writes/runs the slice, and the AI reviews it like a Staff peer.

## Part 2 — Per-Slice 4-Beat Loop

Repeat for each approved slice in order:

1. **Whiteboard & Intent (2–4 crisp bullets):**
   - Why this specific slice exists, exact dependency direction, and where runtime control enters and exits.
2. **Build One Thin Slice:**
   - Produce clean, minimal production code honoring the repository's **₹0 infrastructure budget**, loaded standards docs, strict boundaries, and scope.
   - Never add speculative enterprise dependencies or ceremony to the actual code just to demonstrate a concept.
3. **Enterprise & Interview Scale-Up Lens *(Only Where Genuinely Relevant)*:**
   - When the slice touches a real architectural seam, add a tight sidebar mapping how that *exact* seam evolves at enterprise scale — without bloating our personal repo. Typical seams include:
     - **Caching:** `HybridCache` / Redis L1+L2, cache-aside, stampede protection, invalidation keys.
     - **Resilience:** Polly v8 / `Microsoft.Extensions.Resilience` (retry + jitter, circuit breaker, timeout, bulkhead).
     - **Messaging & Consistency:** Transactional Outbox, queues/topics (Service Bus / RabbitMQ / Kafka), DLQs, idempotent consumers.
     - **Observability:** OpenTelemetry traces/metrics/logs, correlation IDs, PII scrubbing, structured logging.
     - **Operations & Security:** `/live` vs `/ready` health checks, rate limiting, AuthN vs AuthZ policy separation, DI lifetimes & captive dependencies, blue/green or strangler-fig cutover.
   - Include **1–2 practical Staff/Architect trade-off Q&As** anchored to the slice.
4. **Verify & Checkpoint:**
   - Run the targeted build/test command for the slice (`dotnet build`/`dotnet test`, `pnpm typecheck`/`pnpm test`, etc.).
   - Answer any user questions and **stop until the user gives the signal to proceed** to the next slice (or switch between Pair and Driver mode).

## Part 3 — Story Handoff

Once all slices for Story `#S` are built and verified, resume [02-story-branch-and-pr.md](../../../shared/delivery/02-story-branch-and-pr.md) at Step 4 (full Verification gates, Dev Validation, Pre-Commit Review Gate, PR, CI, and squash-merge).
