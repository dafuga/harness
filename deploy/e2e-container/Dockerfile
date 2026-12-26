# Multi-arch shared Harness E2E container (linux/amd64 + linux/arm64).
# Build from repository root:
#   docker build -f deploy/e2e-container/Dockerfile -t ghcr.io/dafuga/harness-tester:1.0.0 .

FROM docker.io/oven/bun:1.2.18-slim AS bun-runtime

FROM docker.io/oven/bun:1.2.18-slim AS gate-builder
WORKDIR /build
COPY package.json bun.lock ./
COPY packages/collaboration/package.json packages/collaboration/package.json
COPY packages/desktop/package.json packages/desktop/package.json
COPY packages/e2e-gate/package.json packages/e2e-gate/package.json
COPY packages/engine/package.json packages/engine/package.json
COPY packages/factory-runtime/package.json packages/factory-runtime/package.json
COPY packages/game/package.json packages/game/package.json
COPY packages/hub/package.json packages/hub/package.json
COPY packages/planning/package.json packages/planning/package.json
COPY packages/relay/package.json packages/relay/package.json
COPY packages/remote/package.json packages/remote/package.json
COPY packages/reports/package.json packages/reports/package.json
COPY packages/tracker-hub/package.json packages/tracker-hub/package.json
COPY packages/e2e-gate/src packages/e2e-gate/src
RUN bun install --filter @dafuga01/e2e-gate --production --ignore-scripts --frozen-lockfile --network-concurrency 1 \
 && bun build \
      packages/e2e-gate/src/cli/e2eGateCli.ts \
      packages/e2e-gate/src/cli/e2eBudgetCli.ts \
      packages/e2e-gate/src/cli/e2eEntrypointCli.ts \
      --target bun --outdir /opt/harness-tester

FROM docker.io/library/debian@sha256:734a72b3d6142a71993b4bc580ca01d8ca687f77a2c422d96a961d3376b179bc

ARG DOWNLOAD_KBPS=10000
ARG PLAYWRIGHT_VERSION=1.63.0
ARG NODE_MAJOR=22

ENV DEBIAN_FRONTEND=noninteractive \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    HEADLESS_RUN_ARTIFACTS=/artifacts \
    BUN_INSTALL_CACHE_DIR=/cache/bun \
    HOME=/tmp/e2e-home \
    XDG_CACHE_HOME=/tmp/e2e-home/.cache

# Install base OS tools, Xvfb, ffmpeg/ffprobe, and deterministic fonts.
RUN apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="${DOWNLOAD_KBPS}" update \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="${DOWNLOAD_KBPS}" \
      install --yes --no-install-recommends \
      ca-certificates curl dbus ffmpeg trickle fonts-liberation fonts-noto-cjk \
      fonts-noto-color-emoji git gnupg xauth xvfb xz-utils \
 && rm -rf /var/lib/apt/lists/*

# Install pinned Node 22 LTS from NodeSource.
RUN install -d -m 0755 /etc/apt/keyrings \
 && curl --limit-rate 10M -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
      | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
 && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" \
      > /etc/apt/sources.list.d/nodesource.list \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="${DOWNLOAD_KBPS}" update \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="${DOWNLOAD_KBPS}" \
      install --yes --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/*

# Copy pinned Bun 1.2.18 binary.
COPY --from=bun-runtime /usr/local/bin/bun /usr/local/bin/bun
RUN ln -sf /usr/local/bin/bun /usr/local/bin/bunx

# Install pinned Playwright + Chromium, WebKit, and Firefox into /ms-playwright.
RUN mkdir -p /ms-playwright \
 && trickle -s -d "$DOWNLOAD_KBPS" npm install --maxsockets=1 --no-save --prefix /opt/playwright "playwright@${PLAYWRIGHT_VERSION}" \
 && printf 'Acquire::http::Dl-Limit "%s";\n' "$DOWNLOAD_KBPS" > /etc/apt/apt.conf.d/90harness-rate \
 && /opt/playwright/node_modules/.bin/playwright install-deps chromium webkit firefox \
 && trickle -s -d "$DOWNLOAD_KBPS" /opt/playwright/node_modules/.bin/playwright install chromium webkit firefox \
 && chmod -R a+rX /ms-playwright \
 && rm -rf /var/lib/apt/lists/* /root/.npm /tmp/*

# Install Harness E2E Gate standalone bundles and CLI wrappers.
COPY --from=gate-builder /opt/harness-tester /opt/harness-tester
RUN printf '#!/bin/sh\nexec bun /opt/harness-tester/e2eGateCli.js "$@"\n' > /usr/local/bin/e2e-gate \
 && printf '#!/bin/sh\nexec bun /opt/harness-tester/e2eBudgetCli.js "$@"\n' > /usr/local/bin/e2e-budget-gate \
 && printf '#!/bin/sh\nexec bun /opt/harness-tester/e2eEntrypointCli.js "$@"\n' > /usr/local/bin/harness-tester \
 && chmod 0755 /usr/local/bin/e2e-gate /usr/local/bin/e2e-budget-gate /usr/local/bin/harness-tester

# Non-root user matching Harness container security conventions (10001:10001).
RUN groupadd --gid 10001 e2e \
 && useradd --uid 10001 --gid 10001 --no-create-home --home-dir /tmp/e2e-home --shell /bin/sh e2e \
 && mkdir -p /workspace /artifacts /cache/bun /tmp/e2e-home \
 && chown -R 10001:10001 /workspace /artifacts /cache/bun /tmp/e2e-home

USER 10001:10001
WORKDIR /workspace

ENTRYPOINT ["/usr/local/bin/harness-tester"]
