# Shared Harness E2E Container (`ghcr.io/dafuga/harness-tester`)

Multi-architecture (`linux/amd64` + `linux/arm64`) E2E test container containing:

- Pinned Debian Bookworm slim base + deterministic Liberation/Noto/CJK/emoji fonts
- Pinned Bun (`1.2.18`), Node 22 LTS, Xvfb, `ffmpeg` + `ffprobe`
- Pinned Playwright (`1.63.0`) with Chromium, WebKit, and Firefox under `/ms-playwright`
- Built-in `/opt/harness-tester` binaries: `e2e-gate`, `e2e-budget-gate`, and `harness-tester`
- Non-root user `e2e` (`10001:10001`)

## Visibility & Secret Scanning

`ghcr.io/dafuga/harness-tester` MUST remain a **private** GHCR package. Never bake credentials,
tokens, emails, or private screenshots into the image. The inactive workflow template includes a Trivy
secret scan (`--scanners secret --exit-code 1`) before pushing any digest.

## Local Build & Smoke Test

```bash
docker build -f deploy/e2e-container/Dockerfile -t ghcr.io/dafuga/harness-tester:local .
bash deploy/e2e-container/smoke-test.sh ghcr.io/dafuga/harness-tester:local
```

On dcnuc3 use local rootless Podman as the `harness` account. Leave the system Docker daemon untouched.
The launcher uses `--userns=keep-id:uid=10001,gid=10001` to give the image user access to the run directory without changing host ownership.

```bash
podman --remote=false build --jobs=1 -f deploy/e2e-container/Dockerfile -t ghcr.io/dafuga/harness-tester:1.0.0 .
bash deploy/e2e-container/smoke-test.sh ghcr.io/dafuga/harness-tester:1.0.0
bun src/index.ts test e2e page --suite hub-web --dry-run
```
