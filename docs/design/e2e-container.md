# Shared E2E Test Container with Network Shaping

Status: **Proposed** (Design — Tracker item `yrbfwx`)  
Target audience: Harness Core, Hub, Shared Checks, and all Harness-managed repositories (`harness`, `buildflexity-app`, `fluora`, `nudge`, …)

## 1. Goal & Motivation

BuildFlexity's offline test harness (`scripts/offline-network-proxy.ts`, `tests/e2e/helpers/networkProfiles.ts`, `scripts/native-offline-harness.ts`, and `scripts/network-budget-gate.ts`) proved that deterministic TCP-level network shaping, origin-level fault injection, and automated latency/byte budget gates catch real regressions that clean localhost Playwright runs miss.

Today, however, browser E2E execution across Harness projects is fragmented:

- **Harness** builds a minimal local-only image (`deploy/headless-run/Dockerfile` → `tracker-headless:local`, Debian Chromium only) via `deploy/headless-run/setup.sh`, while `scripts/shared-checks/checkExecution.ts` separately downloads Chromium per host into `$HOME/.harness/playwright-browsers` (`installCheckChromium`) and blocks Linux/NUC delegation for browser suites.
- **BuildFlexity** maintains its own TCP proxy, named network profiles, 503/missing-file QA origin, and budget gate inside `buildflexity-app`.
- **Other projects** (`fluora`, `nudge`, future apps) have to reinvent browser setup, network shaping, artifact capture, and budget gating.

This design extracts BuildFlexity's offline harness into **one versioned, multi-arch Linux E2E container image** pulled by Harness Hub / Tracker tasks, **one matching downloadable macOS VM image** (Apple Virtualization / Tart-style) for iOS Simulator and Mac Electron tests, and a **lightweight Mac-host fallback**—all powered by a **single shared network gate package**, **one config file (`harness.tester.json`)**, and **one unified report format**.

---

## 2. Architecture Overview

```mermaid
flowchart LR
  Hub["Harness Hub / Tracker Task\n(shared-checks or harness e2e run)"] --> Config["Repo harness.tester.json"]
  Hub --> Runtime{"Target Runtime\n(1 config, 3 modes)"}

  Runtime -->|"Web / Linux E2E\n(Mac Colima or rootless Podman on dcnuc3)"| Container["container\nghcr.io/dafuga/harness-tester:vX.Y.Z\n(multi-arch arm64 + amd64)"]
  Runtime -->|"Authoritative iOS / Mac Electron\n(Mac Apple Virtualization)"| MacVM["macos-vm\nharness-tester-macos:vX.Y.Z\n(Tart OCI + Xcode + iOS Sim + Electron)"]
  Runtime -->|"Fast fallback / tight RAM\n(Mac bare metal)"| MacHost["macos-host\n(same @harness/e2e-gate CLI\n+ disposable simctl / Electron)"]

  subgraph Container["Linux E2E Container"]
    PW["Playwright\nChromium / WebKit / Firefox\n+ Xvfb + ffmpeg"]
    Gate["Network Gate\nTCP/CONNECT Shaper + Profiles\n+ 503 / Missing-File Fault Origin"]
    App["App Under Test\n(local prebuilt server OR\nallowlisted dev/staging upstream)"]
    Budget["Byte & Time Budget Gate"]
    PW -->|"HTTP_PROXY / HTTPS_PROXY"| Gate
    Gate --> App
    PW --> Budget
  end

  Container --> Artifacts["Unified /artifacts & Report Format\n(run-summary.json, screenshots, .webm,\ntraces, network-perf-baseline-*.json, budget-report.json)"]
  MacVM --> Artifacts
  MacHost --> Artifacts
```

### Core Principle: One Gate, One Config, One Report Format Across All Three Modes

The network shaper, named profiles, fault-injection origin, and budget evaluator live in one versioned TypeScript package in Harness (`packages/e2e-gate`, exposed as `harness e2e gate` and `harness e2e budget`).

1. **`container` (Linux Docker / Colima)**: baked into `/opt/harness-tester` inside `ghcr.io/dafuga/harness-tester` for all web E2E (Chromium, WebKit, Firefox) on Mac Colima, rootless Podman on dcnuc3, and GitHub Actions.
2. **`macos-vm` (Downloadable macOS VM image)**: baked into `/opt/harness-tester` inside a Tart/OCI macOS VM image (`harness-tester-macos`) with Xcode, iOS Simulator runtimes, and Mac Electron deps preinstalled, pulled by Hub tasks on Apple Silicon Macs (`harbor-mbp-2`, `daniel-primary-mbp`).
3. **`macos-host` (Lighter Mac host fallback)**: invoked directly on the Mac host via the same CLI/package when a VM is too slow, RAM/disk is tight, or both Apple VM slots are busy.

All three modes read the same `harness.tester.json` and emit the exact same `run-summary.json`, `network-perf-baseline-<engine>.json`, and `budget-report.json`.

---

## 3. One Versioned Image (`ghcr.io/dafuga/harness-tester`)

### 3.1 Image Contents & Pinning

Published as a multi-architecture OCI image (`linux/arm64` for Apple Silicon Colima, `linux/amd64` for rootless Podman on dcnuc3 and GitHub Actions) to GitHub Container Registry:

- **Tagging**: `ghcr.io/dafuga/harness-tester:<major>.<minor>.<patch>` (immutable SemVer) plus digest pins (`@sha256:...`). No floating `:latest` in repo configs.
- **Base OS**: pinned Debian Bookworm slim (`@sha256:...`, matching `deploy/container-browser/Dockerfile` reproducibility practices) with snapshot-pinned APT indices and `Acquire::http::Dl-Limit` rate limiting during builds.
- **Runtimes**: pinned **Bun** + **Node 22 LTS** + `git`, `ca-certificates`, `xvfb`, `xauth`, `dbus`, `ffmpeg` (with `ffprobe` for `.webm` validation), and Liberation/Noto/CJK/emoji fonts so screenshot text metrics stay consistent across Mac, NUC, and CI.
- **Browsers**: pinned **Playwright** version with **Chromium, WebKit, and Firefox** pre-installed under `/ms-playwright` (`PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`). Projects never run `playwright install` at test time.
- **Built-in Harness E2E Gate (`/opt/harness-tester`)**:
  - `e2e-gate` (TCP/HTTP CONNECT shaper + HTTP control plane + state-file watcher)
  - `e2e-fault-origin` (reverse-proxy fault injector for 503 and missing-file rules)
  - `e2e-budget-gate` (byte/time budget evaluator + Markdown/JSON reporter)
  - `harness-tester` (starts gate/origin, enforces target allowlist, runs project command, runs budget gate, flushes `/artifacts`, cleans up child processes)
- **Non-root user**: `e2e` (`10001:10001`), matching `deploy/container-browser/Dockerfile`.

### 3.2 Network Gate & Named Profiles

Generalized directly from BuildFlexity's `scripts/offline-network-proxy.ts` and `tests/e2e/helpers/networkProfiles.ts`:

- **Transport**: TCP/HTTP CONNECT and HTTP proxy listening on loopback inside the container (default `:18778`, control API `:18779`). Uses a shared leaky-bucket `SharedBandwidthLimiter` across all concurrent sockets per direction so parallel asset fetches compete for the same pipe, just like a real cellular link.
- **Deterministic PRNG**: Mulberry32 `seededRandom(seed)` so jitter, stalls, drops, and hangs replay identically for a given `--seed`.
- **Named Profiles** (canonical set baked into the gate):

| Profile     | RTT (base + jitter) | Down      | Up       | Stalls    | Drops          | Hangs | On/Off Schedule                    |
| ----------- | ------------------- | --------- | -------- | --------- | -------------- | ----- | ---------------------------------- |
| `good-lte`  | 130 ms + 0..70 ms   | 1.01 MB/s | 169 KB/s | 0%        | 0%             | 0%    | Continuous                         |
| `bad-lte`   | 428 ms + 0..270 ms  | 180 KB/s  | 84 KB/s  | 5% (1 s)  | 0%             | 0%    | Continuous                         |
| `3g`        | 1820 ms + 0..360 ms | 50 KB/s   | 50 KB/s  | 0%        | 0%             | 0%    | Continuous                         |
| `flaky`     | 428 ms + 0..270 ms  | 180 KB/s  | 84 KB/s  | 10% (3 s) | 10% after 8 KB | 2%    | 20s on / 5s off / 20s on / 45s off |
| `offline`   | —                   | 0 B/s     | 0 B/s    | —         | 100% immediate | —     | Active sockets torn down           |
| `dead-zone` | —                   | —         | —        | —         | —              | 100%  | Accepts TCP, never responds        |

- **Control Plane** (two compatible interfaces):
  1. **HTTP Control API** (`http://127.0.0.1:18779`):
     - `GET /status` and `GET /stats` → active profile, seed, `requests`, `bytesDown`, `bytesUp`, `shaped`, `dropped`, `stalled`, `hung`.
     - `POST /stats/reset` → zero traffic/shape counters between measured steps.
     - `POST /profile` (`{ name, seed }`) / `POST /offline` (`{ offline: true|false }`) / `POST /rules` (custom per-path `NetworkShapeRule` overrides).
     - `POST /faults` → configure 503 and missing-file injection dynamically during a spec.
  2. **State File Watcher** (`--state-file <abs-path>`): polls every 100 ms; missing/corrupt state fails closed (`offline`), preserving BuildFlexity's CLI and iOS Simulator workflow.

### 3.3 Fault Injection (503 & Missing-File)

Generalized from BuildFlexity's QA origin in `scripts/native-offline-harness.ts`:

- An optional local reverse-proxy origin (`:3345` by default, reached through the CONNECT gate) sits in front of the app's local prebuilt server or allowlisted dev/staging backend.
- **HTTP 503 Injection**: configurable `{ rate, pathPrefix, method?, status?, retryAfterSeconds?, seed }` — returns `503 Service Unavailable` with `{ "message": "Injected E2E 503" }` for matching requests without touching upstream infrastructure.
- **Missing-File Fault Injection**: two generic primitives that cover BuildFlexity's missing-document / missing-report workflows and other apps' broken-asset tests:
  1. **HTTP 404/410 rule**: `{ pathPattern, status: 404 | 410, times? }` to simulate deleted blobs/attachments/CDN files.
  2. **Stream/JSON field transform rule**: configurable NDJSON/JSON response filter (e.g. marking a matching key `missing: true, size: 0` in a streamed manifest) declared as a project-provided pure transform module or JSON rule.
- **Safe Logging**: the origin logs only `{ t, method, path, query, status, durationMs, injected }` to `/artifacts/origin-requests.ndjson` — never headers, cookies, auth tokens, or bodies.

### 3.4 Byte & Time Budget Gate

Generalized from BuildFlexity's `scripts/network-budget-gate.ts` and `docs/perf/network-budgets.json`:

- **Input**:
  - Project budget file (e.g. `docs/perf/network-budgets.json`, schema `version: 2`, with `status: "provisional" | "agreed"`, `margin: { percent, minMs }`, `byteFloor`, `optionalEngines`, `budgets[]`, and optional `downloads[]`).
  - One or more measurement directories containing `network-perf-baseline-<engine>.json` (per-step medians of `medianReadyMs`, `medianTimeMs`, and `medianTotalBytes`).
- **Evaluation semantics**:
  - Statuses: `pass`, `warn` (inside noise margin or `warnOnly: true` such as `3g`), `known-miss` (over target but under `knownMiss.ceilingTimeMs` / `ceilingBytes` with linked fix ticket), `miss`, `missing`.
  - Modes: `--mode=warn` on PR checks (prints table and writes `/artifacts/budget-report.json`, exits 0); `--mode=fail` on staging/release checks (exits 1 on any `miss` or `missing`).
  - Optional `--propose` and `--markdown` subcommands stay available so any project can refresh its committed budget table and rendered Markdown doc.

### 3.5 Artifacts, Screenshots, and Video

Every container run mounts a dedicated host directory at `/artifacts` (exposed inside the container as `HEADLESS_RUN_ARTIFACTS=/artifacts` and `PLAYWRIGHT_OUTPUT_DIR=/artifacts/playwright`):

| Artifact                 | Path under `/artifacts`                      | Notes                                                                                                                  |
| ------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Summary manifest         | `run-summary.json`                           | Image digest, git SHA, profile, seed, exit code, durations, artifact inventory                                         |
| Screenshots              | `screenshots/<suite>/<state>-<viewport>.png` | Compatible with Harness `harness verify run` / `harness api screenshot`                                                |
| Delivery / failure video | `feature-delivery.webm` / `videos/*.webm`    | Validated by `ffprobe` (video track, WebM container, `< 64 MiB`, matching `scripts/deliver-feature/recordDelivery.ts`) |
| Playwright traces        | `traces/*.zip`                               | Retained on failure or when `trace: "on"`                                                                              |
| Perf measurements        | `perf/network-perf-baseline-<engine>.json`   | Input to `e2e-budget-gate`                                                                                             |
| Budget verdict           | `budget-report.json` & `budget-report.md`    | Machine-readable verdict + human table                                                                                 |
| Safe network logs        | `origin-requests.ndjson`, `gate-stats.json`  | Counter/metadata only; zero credentials or payloads                                                                    |

---

## 4. How a Hub Task Pulls and Runs It

### 4.1 Unified Entrypoint

Introduce `harness e2e run` (and evolve `headless-run` to delegate to it) so Hub tasks, `scripts/shared-checks.ts`, `scripts/deliver-feature.ts`, and local developers all use the exact same runner:

```bash
harness e2e run \
  --suite <name> \
  [--profile bad-lte] \
  [--seed 1] \
  [--budget-mode warn|fail] \
  [--target local|dev|staging] \
  [--artifacts <dir>]
```

### 4.2 Execution Lifecycle

1. **Read `harness.tester.json`** from the task's checked-out commit/worktree.
2. **Resolve runtime**:
   - `runtime: "container"` → select **Colima** on macOS (`~/.colima/harness-e2e/docker.sock`), **rootless Podman** on dcnuc3, or local Docker on other Linux workers.
   - `runtime: "macos-vm"` → require an Apple Silicon Mac (`harbor-mbp-2` preferred; fail fast with `requiredHost: "harbor-mbp-2"` on Linux). Pull/clone the pinned Tart OCI macOS VM image; if the host lacks a free Apple VM slot, disk headroom, or the user passes `--prefer-host` (and the suite declares `fallbackRuntime: "macos-host"`), fall back to `macos-host` and record `runtimeUsed: "macos-host"` in `run-summary.json`.
   - `runtime: "macos-host"` → run directly on the Mac host with the host-native `harness e2e gate`.
3. **Ensure image**:
   - Inspect local image by pinned `image` + `@sha256` digest from `harness.tester.json` (falling back to Harness's default pin).
   - If absent, pull from GHCR using an isolated `DOCKER_CONFIG` (never the user's broken Desktop credential helper, matching `dockerHost.ts`) with download rate limiting and retries. If offline/unreachable, fail with a clear blocker message.
4. **Stage workspace & caches**:
   - Mount the task's clean worktree (or copy into a task-owned Docker volume when strict isolation is required, following `ManagedProviderDockerAdapter`) at `/workspace`, plus the shared read-write dependency cache volume and fresh `/artifacts` mount.
5. **Start container with in-container network gate**:
   - Entrypoint starts `e2e-gate` (with requested profile + seed) and optional `e2e-fault-origin`.
   - Entrypoint validates target URLs against the dev/staging/loopback allowlist before launching any test code.
   - If the suite uses a local prebuilt app (`server.command`, e.g. `PLAYWRIGHT_PREBUILT=1` local Worker or SvelteKit preview), entrypoint starts it, waits for `server.readyUrl`, and wires `HTTP_PROXY`/`HTTPS_PROXY` + `HARNESS_E2E_GATE_CONTROL_URL` into the test process.
   - Runs the suite's test command (Playwright with Chromium/WebKit/Firefox).
6. **Run budget gate & collect artifacts**:
   - If `budgets` is configured for the suite, runs `e2e-budget-gate --mode=<warn|fail>` over `/artifacts/perf`.
   - Writes `/artifacts/run-summary.json`, tears down all child processes, removes the container (`--rm` + crash-recovery journal), and returns the combined exit code to the Hub task / `scripts/shared-checks.ts`.

### 4.3 Multi-Project Examples

| Project          | Local / Remote App Setup                                                | Suites in Container                                                                                                    | Stays on Mac Host                                                                                      |
| ---------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Harness**      | Prebuilt Reports / Hub / Console static/node server                     | Playwright Chromium explorer, catalog, visual evidence, `feature-delivery.webm`                                        | Mac Electron (`packages/desktop` native unload/window/Touch ID) via `macos-vm` (fallback `macos-host`) |
| **BuildFlexity** | Prebuilt Cloudflare Worker (`PLAYWRIGHT_PREBUILT=1`) or `dev`/`staging` | Playwright Chromium + WebKit iPad offline workflows, `bad-lte`/`3g`/`flaky`/`offline` + 503/missing-file + budget gate | iOS Simulator (`scripts/native-offline-harness.ts`) via `macos-vm` (fallback `macos-host`)             |
| **Fluora**       | Prebuilt web app or `dev`/`staging`                                     | Playwright Chromium/WebKit/Firefox E2E + cellular profile + byte/time budget gate                                      | iOS Simulator via `macos-vm` / `macos-host` (if native wrapper added)                                  |
| **Nudge**        | Prebuilt web app or `dev`/`staging`                                     | Playwright Chromium/WebKit E2E + flaky/offline sync tests + `feature-delivery.webm`                                    | Native mobile simulator via `macos-vm` / `macos-host` (if applicable)                                  |

---

## 5. Per-Project Config File (`harness.tester.json`)

Each repository opts in with one committed, schema-validated `harness.tester.json` at its root (no code execution required to inspect it):

```json
{
	"$schema": "https://harness.dev/schemas/e2e-config.v1.json",
	"version": 1,
	"image": "ghcr.io/dafuga/harness-tester:1.0.0@sha256:...",
	"macosImage": "registry.lan:5000/harness-tester-macos:1.0.0@sha256:...",
	"browsers": ["chromium", "webkit"],
	"resources": {
		"cpus": 2,
		"memoryMiB": 4096,
		"shmMiB": 1024,
		"timeoutMs": 900000
	},
	"targets": {
		"allowed": {
			"local": "http://127.0.0.1:3323",
			"dev": "https://dev.example.pages.dev",
			"staging": "https://staging.example.pages.dev"
		}
	},
	"setup": {
		"install": ["bun", "install", "--frozen-lockfile", "--network-concurrency", "1"],
		"build": ["bun", "run", "build"]
	},
	"server": {
		"command": ["bun", "scripts/start-prebuilt-worker.ts"],
		"readyUrl": "http://127.0.0.1:3323/health",
		"readyTimeoutMs": 60000,
		"env": {
			"PLAYWRIGHT_PREBUILT": "1"
		}
	},
	"gate": {
		"defaultProfile": "good-lte",
		"defaultSeed": 1,
		"faultOrigin": true
	},
	"budgets": {
		"file": "docs/perf/network-budgets.json",
		"prMode": "warn",
		"releaseMode": "fail"
	},
	"suites": {
		"web-offline": {
			"runtime": "container",
			"command": ["bunx", "playwright", "test", "tests/e2e/expanded-offline-workflows.spec.ts"],
			"profile": "bad-lte",
			"browsers": ["chromium", "webkit"]
		},
		"network-perf": {
			"runtime": "container",
			"command": ["bunx", "playwright", "test", "tests/e2e/network-performance.spec.ts"],
			"budgetGate": true
		},
		"ios-offline": {
			"runtime": "macos-vm",
			"fallbackRuntime": "macos-host",
			"command": ["bun", "scripts/native-offline-harness.ts", "suite"],
			"profile": "bad-lte",
			"budgetGate": true
		}
	},
	"credentials": {
		"envFromVault": ["HARNESS_E2E_EMAIL", "HARNESS_E2E_PASSWORD"]
	}
}
```

Key design choices:

- **Explicit target allowlist**: `targets.allowed` only accepts `local`, `dev`, or `staging` keys; schema validation rejects `preprod` or `production` keys or hostnames matching prod patterns.
- **No secrets in config**: `credentials.envFromVault` names _which_ ephemeral test-account keys the runner should inject at runtime, never their values.
- **Static & inspectable**: Harness `scripts/shared-checks.ts` and Hub can read `harness.tester.json` from any Git commit tree without executing repo code.

---

## 6. Where It Runs (Colima on Mac, Podman on dcnuc3, CI)

| Host                                           | Engine                                                                                                                                                                                                       | Architecture  | Resource Policy                                                                                   | Notes                                                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Mac (`daniel-primary-mbp`, `harbor-mbp-2`)** | Colima profile `harness-browser` (or `harness-e2e`), `--vm-type=vz`, `--cpus=2`..`4`, `--memory=4`..`6` GB, `--disk=30`, `--mount=none` (or scoped worktree mount), `--activate=false`, `--ssh-config=false` | `linux/arm64` | Joins `withMacHeavyTestLane` + `ResourceQueueService`; stays within 10 GB combined Mac RAM budget | Reuses isolated `DOCKER_CONFIG` from `dockerHost.ts`; never touches Docker Desktop or default SSH config               |
| **NUC (`dcnuc3` / Linux workers)**             | Local rootless Podman as `harness` with `--remote=false`                                                                                                                                                     | `linux/amd64` | `--cpus=2`, `--memory=4096m`, `--memory-swap=4096m`, `--pids-limit=512`, `--shm-size=1g`          | Offloads portable browser E2E from Macs; allows `scripts/shared-checks.ts` to dispatch containerized E2E to NUC safely |
| **GitHub Actions**                             | Native Docker on `ubuntu-latest`                                                                                                                                                                             | `linux/amd64` | Runner defaults                                                                                   | Pulls exact same GHCR digest; eliminates `playwright install` step in CI                                               |

### Shared Checks Integration (`scripts/shared-checks.ts`)

- Replaces `installCheckChromium` and host `PLAYWRIGHT_BROWSERS_PATH` management for containerized suites.
- `checkExecution.ts` checks `harness.tester.json`:
  - `runtime: "container"` suites become eligible for **NUC Linux offload** (expanding beyond the current 4-test `linuxTests` allowlist in `checkScheduling.ts`) while keeping Mac Colima as a local fallback.
  - `runtime: "macos-host"` suites continue to require a Mac runner (`harbor-mbp-2` / `daniel-primary-mbp`).

---

## 7. Downloadable macOS Test Environment (`macos-vm` + `macos-host` Fallback)

Two workloads fundamentally require macOS APIs and cannot run in a Linux container:

1. **iOS Simulator suites** (BuildFlexity's Capacitor/WKWebView + native `URLSession` background downloads, Xcode builds, `xcrun simctl`, `rwi.py` Web Inspector).
2. **Mac Electron / native suites** (Harness Desktop native `beforeNavigate`/`beforeunload` dialogs, macOS window lifecycle, Touch ID / Keychain integration).

Rather than leaving Mac-side tests as an ad-hoc snowflake on each laptop, Hub tasks pull a **versioned macOS VM image** the same way they pull the Linux container, with a **lighter `macos-host` fallback** when VM overhead or slot limits make bare-metal host execution preferable.

### 7.1 How the Downloadable macOS VM Image Works (`macos-vm`)

- **Runtime**: Apple Virtualization Framework via **Tart** (`tart pull`, `tart clone`, `tart run --no-graphics --dir=workspace:... --dir=artifacts:...`, `tart exec`, `tart delete`).
- **OCI Distribution**: Tart stores macOS VM images as standard OCI artifacts. We build one pinned golden image per Xcode/macOS release (`harness-tester-macos:<semver>@sha256:...`) containing:
  - Pinned macOS (arm64) + Command Line Tools + Xcode + required iOS Simulator runtime(s)
  - Pinned Bun, Node 22, CocoaPods, Playwright/Electron macOS dependencies, `ffmpeg`/`ffprobe`
  - Preinstalled `/opt/harness-tester` (the **exact same** `e2e-gate`, `e2e-fault-origin`, `e2e-budget-gate`, and named profiles as the Linux container)
  - Pre-booted & warmed default Simulator device template (so clones do not pay first-time Simulator creation cost)
- **Per-Run Ephemeral Cloning**: Because APFS supports copy-on-write cloning, `tart clone <base> <run-id>` takes **1–3 seconds** and consumes almost zero extra disk beyond writes during the test run. When the run finishes (or crashes and is reaped by `harness hygiene`), `tart delete <run-id>` reclaims 100% of dirty state (Simulator storage, DerivedData, Electron profiles, Keychain).
- **Unified Gate & Reports**: Inside the VM, the entrypoint launches `e2e-gate` + `e2e-fault-origin`, mounts `/workspace` and `/artifacts` over VirtioFS, runs the suite command, runs `e2e-budget-gate`, and writes the exact same `run-summary.json`, `network-perf-baseline-<engine>.json` (`ios-simulator`, `macos-electron`), and `budget-report.json`.

### 7.2 Lighter Fallback on the Mac Host (`macos-host`)

When a macOS VM is too heavy (e.g. rapid PR iteration on `daniel-primary-mbp`, low free disk, or both Apple VM slots already in use):

- `harness e2e run --suite <name> --prefer-host` (or automatic fallback when `fallbackRuntime: "macos-host"` is declared and VM slots are saturated) runs the exact same suite command on the Mac host.
- Starts the host-native `harness e2e gate` on `--port-base N` (`N` origin, `N+1` CONNECT gate, `N+2` control API) and passes the gate port to the app (`SIMCTL_CHILD_BUILD_FLEXITY_QA_PROXY_PORT` for iOS Simulator; `--proxy-server=http://127.0.0.1:<port>` for Electron) without touching Mac Wi-Fi or system proxy settings.
- Uses a task-owned disposable Simulator (`xcrun simctl create` / `erase` / `delete` via `harness hygiene`) and temporary Electron `--user-data-dir`, writing the identical `/artifacts` layout and recording `"runtimeUsed": "macos-host"` in `run-summary.json`.

### 7.3 Apple Virtualization Constraints

- **2-VM-per-Mac Licence Limit**: Apple's macOS SLA and `Virtualization.framework` enforce a hard cap of **2 concurrent macOS VMs per Apple Silicon Mac**. (Colima's Linux VM does _not_ count toward this limit.) `ResourceQueueService` must track a `macos-vm` semaphore (default `1` on `daniel-primary-mbp`, up to `2` on `harbor-mbp-2`) so tasks never hit an opaque virtualization error.
- **No Nested Virtualization Needed for iOS Simulator**: On Apple Silicon, iOS Simulator executes arm64 binaries natively inside an arm64 macOS guest; however, graphics run through `VZMacGraphicsDeviceConfiguration` (paravirtualized Metal), which is slightly slower than bare-metal GPU for heavy WebGL/PDF canvas rendering.
- **Disk Footprint**: A macOS + Xcode + 1 iOS Simulator runtime image is ~35–55 GB compressed in OCI and ~65–90 GB uncompressed on disk. Pushing/pulling 45 GB over home internet to GHCR is slow and risks egress/storage bills; mirroring the OCI image on a **local LAN OCI registry on `dcnuc3`** (with optional GHCR backup for CI/off-LAN) turns pulls into a ~6–8 minute one-time LAN download per Mac.

### 7.4 Options Comparison (with Numbers)

| Dimension                       | Option A: Tart OCI macOS VM (LAN mirror + GHCR)                                                                        | Option B: Lume OCI macOS VM                           | Option C: Mac Host Direct (`macos-host`)                              | Option D: GitHub Actions `macos-15` Runner                                    |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **Image / Artifact Size**       | 35–55 GB compressed (65–90 GB uncompressed on APFS)                                                                    | 35–55 GB compressed (65–90 GB uncompressed)           | 0 GB image (uses host Xcode + runtime)                                | Managed by GitHub (no local disk)                                             |
| **First Pull Time**             | ~6–8 min on 1 Gbps LAN mirror (~60–90 min on 100 Mbps WAN)                                                             | Same as Tart                                          | 0 s (requires pre-installed host Xcode)                               | 0 s pull, ~2–4 min job setup + deps                                           |
| **Per-Run Clone + Boot**        | 1–3 s APFS clone + 15–30 s cold boot (~3–5 s from suspended snapshot)                                                  | 1–3 s APFS clone + 15–30 s cold boot                  | 0 s                                                                   | ~30–60 s runner provisioning                                                  |
| **iOS Simulator Boot**          | ~15–35 s (paravirtualized Metal)                                                                                       | ~15–35 s                                              | ~10–20 s (bare-metal GPU)                                             | ~25–45 s (virtualized Mac)                                                    |
| **RAM per Run**                 | 6–8 GB VM allocation (4 CPU)                                                                                           | 6–8 GB VM allocation                                  | 2–4 GB (shares host OS)                                               | Fixed 7–14 GB (hosted)                                                        |
| **Concurrency / Mac**           | Hard max **2 macOS VMs** (Apple SLA/framework)                                                                         | Hard max **2 macOS VMs**                              | Limited by RAM/CPU (typically 1–2 sims)                               | Parallel jobs (paid per minute)                                               |
| **Isolation & Reproducibility** | **High** (clean APFS clone, pinned Xcode/OS/fonts, zero host pollution)                                                | **High** (newer ecosystem, less CI tooling than Tart) | **Medium** (host Xcode/OS drift possible; relies on `simctl` cleanup) | **High**, but no local LAN/dev-box access                                     |
| **Monthly Cost**                | **$0/mo** on `dcnuc3` LAN registry (GHCR free tier has 500 MB–2 GB; 50 GB image on GHCR ≈ $12–$25/mo storage + egress) | Same as Tart                                          | **$0/mo**                                                             | **$0.062–$0.08/min** (~$18–$24/mo for 300 min; ~$150+/mo for heavy daily E2E) |

### 7.5 Recommendation

1. **Adopt Option A (Tart + LAN OCI registry on `dcnuc3`) as the standard `macos-vm` runtime**, paired with **Option C (`macos-host`) as the fast fallback**, both driven by `harness e2e run` and `harness.tester.json`.
2. **Why Tart over Lume**: Tart has mature OCI registry push/pull, proven APFS CoW cloning, headless `--no-graphics` + VirtioFS directory sharing, and widespread Packer/CI tooling on Apple Silicon.
3. **Why LAN OCI mirror on `dcnuc3` instead of GHCR-only for macOS images**: Linux containers (~1.5–2.5 GB) fit comfortably on GHCR; macOS+Xcode images (~45 GB) should live primarily in a lightweight local OCI registry (`registry:2`) on `dcnuc3` (backed up to object storage/R2 if off-LAN pulls are needed), avoiding GHCR storage/egress fees and 60-minute WAN pulls.
4. **Routing Policy**:
   - **Release / staging gates & `harbor-mbp-2`**: default to `macos-vm` (1 VM slot via `ResourceQueueService`) for bit-for-bit Xcode/iOS/Electron reproducibility and zero host drift.
   - **Interactive PR checks on `daniel-primary-mbp`** (or when `macos-vm` slot/disk is unavailable): fall back to `macos-host` so Daniel's laptop stays well under the 10 GB combined RAM cap and fast iterations skip the 20 s VM boot.
   - **Unify reporting**: `e2e-budget-gate` merges `chromium`, `webkit`, `firefox`, `ios-simulator`, and `macos-electron` rows into one budget verdict regardless of whether Mac rows came from `macos-vm` or `macos-host`.

---

## 8. Caching Strategy

1. **Container image layers (browsers + OS + gate)**:
   - Pre-built in CI on image-definition changes only and cached in GHCR.
   - Colima VM and rootless Podman on dcnuc3 keep the active pinned image + 1 previous version; a housekeeping sweep prunes untagged/older images to stay within the Colima disk cap (`--disk=30` GB).
   - Zero runtime browser downloads (`playwright install` is gone from check execution).
2. **Package manager cache (`bun` / `node_modules`)**:
   - Never baked into the shared image (keeps one image for all repos).
   - Mounted as a persistent host-managed Docker volume (`harness-e2e-bun-cache`) at `/cache/bun` (`BUN_INSTALL_CACHE_DIR=/cache/bun`), keyed by lockfile hash.
3. **App build outputs**:
   - Ephemeral per worktree/commit inside `/workspace`; not shared across commits to prevent stale-bundle contamination (critical for `PLAYWRIGHT_PREBUILT=1` accuracy).
4. **Check proof cache (`SharedCheckCache`)**:
   - Extend `checkKey()` in `scripts/shared-checks/checkCache.ts` to include the pinned `harness.tester.json` image digest + suite profile + seed, so unchanged trees with the same image digest reuse verified results, while an image bump automatically invalidates stale browser proofs.

---

## 9. Security Model

1. **No secrets baked into images (Linux container or macOS VM)**:
   - Neither the Linux Dockerfile nor the Tart macOS VM Packer/build script embeds credentials, Apple IDs, Keychain items, tokens, or `.env` files.
   - Image build CI runs a layer/env secret scan before pushing to GHCR / LAN OCI registry.
2. **Runtime-only test credentials**:
   - Seeded test account credentials (listed in `credentials.envFromVault`) are resolved by the host runner (via Credential Vault / approved secret store) and passed into the container or macOS VM via an ephemeral `tmpfs` file (mode `0400`) or stdin pipe — never via `docker inspect`-visible build args, labels, VM disk writes, or committed files.
   - Proxy, fault origin, and runner logs record only method, path, status, duration, and byte/shape counters. Auth headers, cookies, passwords, and response bodies are never logged or written to `/artifacts`.
   - For `macos-vm`, destroying the APFS clone (`tart delete <run-id>`) guarantees no test cookies, Simulator storage, or Electron profile survives after the run.
3. **Dev / Staging / Local Only (Hard Guard)**:
   - Both the host launcher and the in-container `e2e-gate` / `e2e-fault-origin` enforce a strict upstream allowlist: only loopback (`127.0.0.1` / `localhost`) and explicitly configured `dev` or `staging` origins are permitted.
   - Any URL matching `preprod`, `prod`, or unlisted production domains is rejected before the container starts and refused by the proxy at connect time.
4. **Container Hardening & Hygiene**:
   - Non-root user (`10001:10001`), `--cap-drop=ALL`, `--security-opt=no-new-privileges`, `--read-only` rootfs with bounded `tmpfs` mounts (`/tmp`, `/dev/shm`), `--init`, `--pids-limit=512`, and strict CPU/memory caps.
   - For local-only suites (`target: "local"`), default to `--network=none` so tests cannot accidentally reach the internet or LAN. For `dev`/`staging` suites, container egress routes exclusively through the allowlisted `e2e-gate` (blocking private RFC-1918 LAN IPs and cloud metadata `169.254.169.254`).
   - Every container carries `--label=harness.e2e.owner=<task-id>` and registers with `harness hygiene` / launch-journal crash recovery (matching `ManagedProviderDockerAdapter`) so killed or timed-out tasks never leak containers or volumes.

---

## 10. Wayfinder Ticket Breakdown

### Map: Shared E2E Test Container & Downloadable macOS Environment

- **Destination**: One versioned multi-arch Linux GHCR image (`ghcr.io/dafuga/harness-tester`) and one matching downloadable Tart OCI macOS VM image (`harness-tester-macos`, with a lightweight `macos-host` fallback), all sharing the same network shaping + fault-injection gate, byte/time budget gate, `harness.tester.json` config, and unified artifact/report format across Mac Colima, Mac Apple Virtualization, and rootless Podman on dcnuc3.
- **Notes**: Base the gate, profiles, fault injection, and budget evaluator on BuildFlexity's proven scripts (`offline-network-proxy.ts`, `networkProfiles.ts`, `native-offline-harness.ts`, `network-budget-gate.ts`) without modifying BuildFlexity until the migration ticket. Respect Apple's 2-VM-per-Mac limit, keep total Mac RAM under 10 GB on interactive Macs, and never bake secrets into either image.
- **Not yet specified**:
  - Whether Fluora and Nudge need custom response-transform fault plugins beyond generic HTTP 503 / 404 rules.
  - Exact image retention policy (Linux GHCR + `dcnuc3` LAN OCI registry) and automated Xcode/Playwright bump cadence.
- **Out of scope**:
  - Running iOS Simulator or Mac Electron inside Linux containers (covered by `macos-vm` and `macos-host` instead).
  - Preprod or production E2E execution through this harness.
  - Replacing unit test runners (`vitest`) that do not need browsers or network shaping.

### Child Tickets

| #   | Ticket                                                                           | Type                  | Size  | Blocked By     | Summary & Acceptance Criteria                                                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------- | --------------------- | ----- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1  | **Finalize `harness.tester.json` schema & CLI contract**                         | `wayfinder:grilling`  | **S** | —              | Confirm config schema fields (`image`, `macosImage`, `targets.allowed`, `suites` with `runtime` + `fallbackRuntime`, `budgets`, `credentials.envFromVault`) and `harness e2e run` / `headless-run` CLI flags with Daniel / CoS.                                                                                               |
| T2  | **Extract shared `@harness/e2e-gate` package (proxy + profiles + fault origin)** | `wayfinder:task`      | **M** | T1             | Port BuildFlexity's TCP/CONNECT shaper, `SharedBandwidthLimiter`, 6 named profiles (`good-lte`, `bad-lte`, `3g`, `flaky`, `offline`, `dead-zone`), HTTP control API + state-file watcher, and 503/missing-file fault origin into Harness with unit tests and dev/staging/loopback allowlist guard.                            |
| T3  | **Extract shared `e2e-budget-gate` evaluator**                                   | `wayfinder:task`      | **S** | T1             | Port BuildFlexity's `network-budget-gate.ts` (`version: 2`, noise margin, `knownMiss` ceilings, `warn`/`fail` modes, `--propose`, `--markdown`) into `@harness/e2e-gate` with unit tests covering multi-engine (`chromium`, `webkit`, `firefox`, `ios-simulator`, `macos-electron`) reports.                                  |
| T4  | **Build & publish multi-arch `ghcr.io/dafuga/harness-tester` Linux image**       | `wayfinder:task`      | **M** | T2, T3         | Author `deploy/e2e-container/Dockerfile` (pinned Debian + Bun + Node 22 + Playwright Chromium/WebKit/Firefox + Xvfb + ffmpeg + `/opt/harness-tester`), GitHub Actions multi-arch (`arm64`+`amd64`) build/secret-scan/push workflow, and smoke test proving all 3 browsers + network shaping + video capture.                  |
| T5  | **Implement `harness e2e run` container & Colima/NUC launcher**                  | `wayfinder:task`      | **L** | T1, T4         | Implement runtime detection (Colima on Mac with isolated `DOCKER_CONFIG`, rootless Podman on dcnuc3), digest-pinned GHCR pull, hardened container flags (`--cap-drop=ALL`, `--read-only`, `--network=none` for local), volume/cache mounting, artifact collection + `ffprobe` validation, and crash-recovery/hygiene reaping. |
| T6  | **Wire `scripts/shared-checks.ts` and `deliver-feature` to `harness e2e run`**   | `wayfinder:task`      | **M** | T5             | Replace `tracker-headless:local` / `installCheckChromium` with `harness e2e run`, include image digest + profile in `SharedCheckCache` keys, and enable NUC Linux offload for `runtime: "container"` suites while keeping `macos-vm`/`macos-host` suites on Mac.                                                              |
| T7  | **Benchmark Tart `macos-vm` + LAN OCI registry prototype on `harbor-mbp-2`**     | `wayfinder:prototype` | **M** | T2             | Stand up a `registry:2` LAN OCI mirror on `dcnuc3`, build a prototype Tart macOS image with Xcode + iOS Simulator + Electron deps + `/opt/harness-tester`, and measure actual image size, LAN pull time, APFS clone/boot time, Simulator boot time, and RAM under load.                                                       |
| T8  | **Implement `macos-vm` (Tart) + `macos-host` fallback in `harness e2e run`**     | `wayfinder:task`      | **L** | T2, T3, T5, T7 | Add Tart pull/clone/run/delete lifecycle + `ResourceQueueService` 2-VM-per-Mac semaphore, automatic `macos-host` fallback (`--prefer-host` or slot/disk pressure) with host-native `harness e2e gate`, and unified `run-summary.json` / `network-perf-baseline-<engine>.json` output.                                         |
| T9  | **Pilot migration: Harness + BuildFlexity (all 3 modes)**                        | `wayfinder:task`      | **M** | T6, T8         | Add `harness.tester.json` to `harness` and `buildflexity-app`, prove green containerized Chromium+WebKit runs on Mac Colima & rootless Podman on dcnuc3 plus `macos-vm` & `macos-host` runs for iOS Simulator and Mac Electron, and retire duplicate proxy/budget scripts in BuildFlexity.                                    |
| T10 | **Rollout template & docs for Fluora, Nudge, and future projects**               | `wayfinder:task`      | **S** | T9             | Publish starter `harness.tester.json` generator (`harness generate e2e-config` or template), update `headless-run` skill, and onboard Fluora and Nudge.                                                                                                                                                                       |

### Sizing Legend

- **XS**: < 2 hours (small config/doc change)
- **S**: 0.5 day (focused single-module task or grilling session)
- **M**: 1–2 days (package extraction, image pipeline, or integration with tests)
- **L**: 2–3 days (cross-host container launcher with Colima/NUC/hygiene/security tests)
