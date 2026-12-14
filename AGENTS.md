# AGENTS.md

This is a Harness CLI project. Treat Harness as the operating contract for every code change in this repository.

The shared Harness rules live once, in `.codex/skills/harness/SKILL.md`: contracts first, bug and regression loops, measurement evidence, UI design patterns, module naming, responsibility categories, type files, screenshot evidence, concise writing. This file keeps only the rules specific to this repository.

## Agent skills

### Issue tracker

Planning maps and their tickets are GitHub issues on `dafuga/harness`; `wayfinder` follows the Wayfinding operations there. See `docs/agents/issue-tracker.md`.

### Domain docs

Harness contracts are the domain docs: start from `harness contracts map` and `harness info <topic>`.

## Required Harness Workflow

- Read this file and `.codex/skills/harness/SKILL.md` before changing code. Module/pipeline coordinators read `.codex/skills/harness-coordinator/SKILL.md` instead of the full skill.
- Use Harness generators for supported code shapes instead of hand-rolling new structure.
- Ask `harness info <topic>` before adding unfamiliar code or choosing a scaffold shape.
- For non-trivial work, ask what the loop should prove, search templates, then create or continue a `harness loop`.
- Add or update focused unit and E2E coverage for changes to audit rules, generators, or CLI behavior. When changing URL structure, tab aliases, defaults or canonicalization, run `test/utils/explorer-route.test.ts`, `test/utils/console-canonical.test.ts` and `test/utils/explorer-legacy.test.ts` together alongside the affected standard browser matrix, even when broad CLI/native suites are deferred.
- When relocating modules, run their existing namespace-spy tests against the declaration module imported by the subject; retain separate coverage of supported public forwarding entries.
- Keep renderer assertions in test-owned modules. Shared fixture data consumed by setup/build scripts must pass the plain-runtime setup import guard in `test/preview-shells-runner.test.ts`.
- Before replacing iteration, collection construction or property access in code that takes in-memory JSON, characterize through its public entry what admission accepts before serialization: own iterators, species and getters included. A JSON round trip holds none of them, so its parity is not enough; keep those cases in the normal tests.
- When adding shared UI imports, declare their source reference bindings and run `test/shared-select-impact.test.ts`, `test/shared-search-impact.test.ts` and `test/shared-alias-index.test.ts` before handing off the component.
- When changing shared explorer frames or their imports, include `packages/reports/test/components/explorer-screens.test.ts` in the focused regression command. Keep data readers in data/store modules so frames do not import entity-specific panes.
- Keep files small, focused, and aligned with `harness.audit.json` limits.
- When changing a helper recorded by `local-helper-ownership`, keep its original migration definition and record the intentional update in `followUps` with the implementation commit and reason. Run `test/services/unit-index.test.ts` alongside the owning workspace's checks before landing.
- Ownership review follows ledger membership, including bridge factories and initializers in `shared-service-ownership`. When their behavior changes, preserve earlier reviews, record the new committed definition, regenerate the review object pack and run the same unit-index guard even when full CLI/native suites are deferred.
- When adding, editing or regenerating unit registry manifests or contracts, review the real responsibility and every field description against the implementation. Run `harness units check` and the unchanged `bun x vitest run test/readable-unit-contracts.test.ts`, even when broad CLI/native suites are deferred. Keep the guard assertions intact. Reindex to zero pending updates and run the unchanged shared-alias, shared-select and shared-search impact tests. Reviewed operation errors use `errorStatus: "declared"`; inferred statuses allow reindexing to replace them.
- When widening shared catalog or search categories, run desktop typecheck and the existing workspace-search and workspace-route tests. Shared categories must not silently expand a consumer's supported routes.
- Submit the committed candidate with `bun run check --item <tracker-id>` before handing it back. The host queue selects affected tests plus smoke and scoped static checks. Submit a combined release with `bun run check --release`. Full checks must go through the queue.
- An agent that works here says so: `harness activity register --label <who> --task <what> --units <ids>`, then `harness activity heartbeat <id>` as it goes (or `HARNESS_AGENT_ID=<id>` on its Harness commands) and `harness activity finish <id>` at the end. `harness info activity` has the rules.

## Shared Preview

- This rule applies once `tracker help` on your computer lists `claim` and `land`. Until that Tracker release is installed, land Harness PRs as before. Every Harness session and Chief of Staff lands Harness PRs through `tracker land <item> <PR>` from the clean PR branch. Use the authoritative per-repository queue for every landing. If the service is unavailable, record the wait on the item. Direct merges and pushes to main bypass its base check. Claim the paths with `tracker claim <item> <path...>` before editing or expanding scope. Read the launch brief for sibling ownership and merge order.
- Keep completed work on the common `main` codebase. Fetch and safely incorporate current remote `main` before landing; preserve unrelated changes and original source history. Route ready, frozen source heads through the coordinated merger so concurrent sessions do not overwrite one another.
- Deliver the actual merged `main` app. Coordinate publication of both runtime source and revision data, select current `main` in the shared preview, and inspect fresh screenshots containing the change before claiming delivery. Report a pending merge or publication explicitly; branch fixtures and older selected commits do not prove current-main delivery.
- Use one persistent browsing preview across Harness chats and worktrees. Reuse the configured preview, verify its live owner and coordinate source/history updates with Platforms. See the local preview details in the Harness skill.
- Follow the shared preview lifecycle in `.codex/skills/harness/SKILL.md`. Do not change ownership ports or directly launch Vite, built servers or `harness report serve` to bypass the existing owner. Another persistent preview requires Daniel's explicit request.
- Automated fixture servers are temporary: use existing test configuration and guaranteed task-owned teardown on every outcome. Preserve the shared preview, other projects' servers, source/history and evidence.

## Harness Project Change Communication

These rules apply only to this Harness repository, including requests made in an external coding chat.

- Treat a request here as a Harness-managed change, using the same project and revision context, registered units, contracts, generators, regression flow, permissions, approval requirements and evidence standards as the app's chat. Existing explicit user authorization still applies.
- Before editing, link the affected registered entity pages or relevant sections and briefly explain the intended change and why each unit needs to be touched. Read its contract, Used In and Uses; distinguish direct edits from dependencies being checked.
- Keep those links in progress updates and questions. If another unit must change, explain that addition before editing it; a dependency graph alone does not authorize unrelated work.
- At handoff, link each changed unit and its History section, explain what changed and why, and identify its actual commits and verification results. Distinguish newly run proof, inherited evidence and unresolved checks.
- Resolve links from real registered ids at the selected branch or commit, preserving their registered kinds and the explorer's category mapping. For an artifact without an explorer page, explicitly identify that gap and link its source; never invent an entity link or call backend code a visual component.
- Keep execution attribution truthful: this chat does not automatically create an app conversation or run. Report an in-app thread, run or approval only when that record actually exists; continue registering external work through Harness activity.

## Concise Writing

- A reason says what changed in this unit in at most 30 words and 200 characters. Each simplification or performance attempt has at most 15 words and 140 characters. `harness explain add` refuses more.
- These are the limits of `"writing": 2` in `harness.verify.json`. A revision that declares `"writing": 1` keeps 20 words an attempt. A reason is held to the version of the revision it explains, never to one read from its date.
- A commit subject has at most 72 characters and starts with `feat:`, `fix:`, `chore:` or `cleanup:`. An optional body, trailers included, has at most 60 words and 400 characters.
- `harness hooks install` adds a commit-msg hook that refuses a longer message. Verification measures the stored messages again, so `--no-verify` does not pass.
- Git hooks are shared by every worktree of a repository. A stage acts only in a worktree that opted into that stage: `harness-hooks` means pre-push and nothing else, and a later stage has an opt-in file of its own.
- A change to the hook wrappers, or a stage added to them, passes `test/hooks-shared-stages.e2e.test.ts` first: an earlier opt-in, a new one and none, and no Harness started for a stage that was not asked for.
- Explain the specific change, the actual attempt and its result. Do not repeat an inventory of the repository.
- The limits bound notes and commit messages only. They never shorten tests, contracts, assertions, traces, transcripts or evidence.
- `harness info hooks` and `harness info explain` have the rules.

## Screenshot Evidence

- Run `harness units guide <id>` before writing component state tests. Write and commit the standard test for NEXT, run `harness verify run --priority agent-test --entity <id>`, then repeat the guide until DONE. REQUIRED states are named unit catalog or dedicated scenario declarations. GUESSES are advisory and do not block DONE until justified and declared as unit states. DONE requires committed tests and verified attached shots at desktop, tablet and mobile, not scratch images.
- Run `harness units check-contract <id>` whenever writing or changing a contract. Review props, defaults, errors, outputs and implied states; use `--all --json` for an inventory. Heuristic success does not prove that a contract is exhaustive.
- Write and commit the entity's standard Playwright tests for every declared state and desktop/tablet/mobile viewport, then run `harness verify run --priority agent-test --entity <id>`. Complete passing entity checks automatically attach screenshots and their record link to Git evidence. Agents need no manual attachment command. Failed or incomplete entity runs attach nothing; uncommitted tests are excluded. Fetch the attached captures with `harness api screenshot`; scoped proof never grants whole-commit verification.
- After squash landing, check the actual remote base commit's prepared history and decode its visible previews. Identical complete Git trees may retain focused captures with their original revision and status; a different tree requires new captures. A feature-branch screenshot alone is not merged delivery.
- When screenshot metadata crosses a projection or transport, run its existing isolation and re-derivation tests alongside browser captures, even when full verification is deferred. Carry opaque source-tree identity and original provenance, without prepared-history cache filenames.
- When changing the screenshot viewer, capture the entity being reviewed as well as the viewer. Reopen that entity at the delivered revision with every device image and page workload figure present; an older selected commit does not prove current delivery.
- Preserve focused runtime measurements across identical complete source trees, using the same identity rule as screenshots. Keep their original tested revision and focused status; source reuse does not grant a full verification verdict.

## Module task handoff

- When a Codex session assigns module implementation to another agent, use `harness task feature <id> --goal <text> --tldr <text>` and `harness task add --input <file>` instead of an ephemeral delegation prompt.
- Every task must name a registered module and include its wanted contract (`responsibility`, `inputs`, `outputs`, `errors`). Harness commits the task to `refs/harness/tasks` before it is eligible for pickup, without committing the source worktree.
- Omitted models use auto: Codex GPT-6-Luna/medium for headless tasks, Claude Haiku 5.5/medium when `verificationFiles` include a `*.spec.*` or `e2e/` file, because Chromium cannot start in the Codex sandbox. A structured quota rejection retries once on the other provider (Haiku 5.5/medium or Luna/max). Explicit models and intelligence never silently fall back.
- Start an assigned foreground worker with `harness task worker --worker <id> --watch`; use `--modules <ids>` to limit pickup. Review isolated worker worktrees and run normal verification before landing changes. Sync with `harness task sync <remote>`; use one repository as the active queue owner.

## Reuse first

Before writing UI, use Card, Pill, Notice and EmptyState from the shared explorer kit;
DataTable, DetailList, CodeLine, Select and SegmentedChoice from shared primitives;
the single status component; and ComparePanes for before/after content. Contracts list
the shared primitives each component uses. Extend the shared folder when a capability
is missing instead of writing the primitive's markup inline. Existing inline exceptions
live in eslint.reuse-allowlist.json; entries and counts may only shrink.

Shared component preview states use their actual caller's stylesheet. At the catalog
review checkpoint, assert the painted treatment of visual variants; tag, class and
text assertions alone do not prove that the intended styles loaded.
After consolidating components across apps, review every retained variant's caller
context; a shared unit's app prefix does not establish it.
State actions finish before capture. The capture helper checks the entered state's
visible marker; a later passing DOM assertion cannot validate pixels recorded earlier.

## UI Design Patterns

Plans for new or changed screens show them first on a design canvas: author artboards in `designs/<canvas>/` with `harness design` (see `harness info design`), check them with `harness design render`, and land them in a pull request.

## Code Rules

The root audit limits are configured in `harness.audit.json`. Its workspace ignores cover Reports, Planning, Desktop, Collaboration, Hub, Remote and Relay; the root check chain delegates to those workspaces' own configured audits. `work/mobile/` holds simulator captures and diagnostics.

- Compose UI as atoms → molecules → organisms → layouts/templates → pages. Reuse the canonical native element atoms and existing shared controls; native markup belongs inside atoms. Declare `@harness-tier` and the relative `@harness-atoms` library directory. Native atom calls preserve bindings/actions and scoped CSS through `atomicComponents()`; keep generated native typings installed. Feature categories and stable unit IDs remain independent of composition level. Run the atomic audit, registry composition guard and normal interaction/catalog coverage. `harness info component` documents the supported APIs.

- Scheduler changes must prove progress across mixed nesting depths, occupied ancestor budgets and pending siblings while preserving priority and headroom.
- Process-runner observer changes must prove fast exit, retained output and delayed synchronous observers in both Bun and Node before broad verification.
- Workspace verification and build entrypoints must join admission and preserve caller arguments; keep the existing workspace entrypoint inventory current. Standalone commands default to one CPU and 2 GiB; inherit supplied reservation limits.
- Application UI design values belong in the shared app token source documented by Styles. Reports, Desktop/iOS and Hub use one palette. New colors, typography, spacing, borders, shadows, opacity, motion and layering values require named tokens and catalog coverage; do not hide them in component CSS, inline styles or literal fallbacks. Keep the standardized app-style-tokens admission checks in normal Reports verification. Data-derived image/chart geometry and structural CSS keywords remain data/layout, and third-party asset colors retain their provenance.

- Before choosing component colors, consult Styles → Colors and its definitions in `appStyleTokensConfig`. Use the documented role and shared control variant; a decorative accent does not establish an action style. Update role guidance and standardized Styles coverage when introducing a new semantic use. Keep one base primary color; document fill, border and contrasting-text treatments beneath it in the same Colors inventory.

- Helpers are pure, synchronous value transformations: the same input gives the same result, without I/O, time/randomness, hidden state, or mutation. Declare reviewed helper contracts with `@pure`; the catalog requires this declaration, its conservative source guard and two distinct consumers. Service classes own operations and effects; models wrap persisted data; shared interfaces and aliases belong under Types. Unknown or effectful functions are not helpers.
- Reserve shared helper folders for pure callable helpers used by at least two distinct components, services or named functions, in any combination. Count actual runtime references; repeated calls by one consumer, type-only references, unused imports and forwarding exports do not establish sharing.
- A helper with one consumer belongs in that consumer's folder, beside the component, service or function that owns it. Keep private helpers out of codebase-wide utility folders. Promote them into shared folders only when a second distinct consumer needs them; move them back when only one remains.
- Preserve registered identities, contracts and history when relocating helpers. Update imports, tests and owned source together. Mixed shared/private modules must be split by responsibility rather than moving a shared helper into one consumer's folder. An unused export has no proven owner; check public API contracts and dynamic/runtime use before removing or relocating it.

- Shared service catalogs require two distinct active runtime owner units. A single-consumer service implementation belongs inside its owning component or code area, with its private helpers. Types, unused imports, repeated references, forwarding exports and indirect page reachability do not establish sharing. Preserve registered identities, contracts and supported public entries when relocating; inspect dynamic/runtime contracts before assigning an unused export to an owner.

- Keep Harness, its coding agents and active checks below the combined 10 GB RAM target. Measure attributed process memory; report shared or unmeasurable usage separately.
- Parallelize independent tasks by default, but run one broad check, build or history prebuild at a time. Use focused standardized tests while editing and reuse running servers.
- Vitest defaults to one worker across workspaces. Increasing concurrency requires measuring the combined peak first. Stop only verified task-owned leftover processes; preserve other sessions and servers.

- Files should stay focused and under 220 lines unless a local audit baseline explicitly tracks existing debt.
- Functions should stay under 55 lines.
- Classes should stay under 120 lines.
- Methods should stay under 35 lines.
- Keep nesting at 4 levels or less.
- Prefer one class per file.
- Keep command modules thin; put orchestration in workflows and reusable logic in focused modules.
- A cache of Git answers keys only names proven immutable: establish the repository's object format first, since hexadecimal shape alone is not immutability. Its tests move refs named like ids of each other supported width and give a Git whose format is unknown.
- A test or build config names each helper it owns from its own file: a workspace without a config inherits it and resolves relative paths from itself. Before a full check, run the root and each inheriting workspace's normal test entrypoint.
- When shared browser fixture dependencies change, prove API-only tests still run with an unavailable browser executable, alongside the actual browser cases. Characterize diagnostics before page announcement and overlapping context/page delivery without duplicates. Monitoring must preserve lazy browser setup.

## Module Naming

Before extending an alias resolver, strengthen its standard lookup matrix with
canonical-name collisions, plural forms and normalization. Canonical names keep
precedence over new aliases.

## Responsibility Categories

Application config modules belong in `src/configs/<category>/`, with one focused file per config. Update generator output and public SDK export plans together; run the standard every-scaffold export-to-emission guard for config relocations. The Configs catalog renders one table per source file, with typed literal values and source-preserving inspection of computed expressions. Do not execute configuration to populate it. Keep framework-required entry files at their supported addresses.

Keep Configs limited to important controls a user, operator or app developer needs to change. Review the concrete tuning need and retain a sensible fixed default when none exists. Declare each public `configControls` entry with its exact source path, value name, audience and purpose; `harness units check` rejects missing or unresolved declarations. Keep schemas, protocol invariants, lookup tables, test/build machinery and documentation internal, and design tokens in Styles. New config scaffolds start internal without automatic `name` or `enabled` fields. Preserve internal units, source contracts and history rather than deleting implementation data to simplify the catalog.

## Type Files

Model contracts show source-declared public methods with the shared service method tables.
Shared interfaces expose their actual fields and callable members; exported constants are not
returned values. Never invent initialization, CRUD or database tables. The separate Table tab
documents committed storage definitions without importing model code or reading live rows.
Keep dynamic schema gaps and each historical revision's own declarations explicit.

## Capture Ingestion Acceptance

- When changing capture limits, strengthen the existing capture cases to prove that rejected media is never opened and cumulative limits apply before decoding. Cover a symlinked evidence directory as well as symlinked files, while preserving the standard case count. Encoded byte limits do not establish a decoded-memory or process RSS limit.

## Child Command Acceptance

Before changing a child environment allowlist, inventory configuration read by the child, its launcher and framework adapter. Strengthen the existing command-boundary cases to prove required synthetic configuration still arrives and unrelated synthetic credentials do not. Keep authentication transport specific to the command that owns it.

Before changing command deadlines, include a nested child in the existing cleanup case. Prove both the wrapper and descendant stop on timeout; stopping the immediate child alone does not establish process-tree cleanup. Preserve protected platform-service rules.
