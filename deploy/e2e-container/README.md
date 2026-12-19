# Shared Harness E2E Container (`ghcr.io/dafuga/harness-e2e`)

Multi-architecture (`linux/amd64` + `linux/arm64`) E2E test container containing:

- Pinned Debian Bookworm slim base + deterministic Liberation/Noto/CJK/emoji fonts
- Pinned Bun (`1.2.18`), Node 22 LTS, Xvfb, `ffmpeg` + `ffprobe`
- Pinned Playwright (`1.63.0`) with Chromium, WebKit, and Firefox under `/ms-playwright`
- Built-in `/opt/harness-e2e` binaries: `e2e-gate`, `e2e-budget-gate`, and `e2e-entrypoint`
- Non-root user `e2e` (`10001:10001`)

## Visibility & Secret Scanning

`ghcr.io/dafuga/harness-e2e` MUST remain a **private** GHCR package. Never bake credentials,
tokens, emails, or private screenshots into the image. The GitHub Actions workflow runs a Trivy
secret scan (`--scanners secret --exit-code 1`) before pushing any digest.

## Local Build & Smoke Test

```bash
docker build -f deploy/e2e-container/Dockerfile -t ghcr.io/dafuga/harness-e2e:local .
bash deploy/e2e-container/smoke-test.sh ghcr.io/dafuga/harness-e2e:local
```
