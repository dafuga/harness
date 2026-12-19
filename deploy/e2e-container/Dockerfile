# Multi-arch shared Harness E2E container (linux/amd64 + linux/arm64).
# Build from repository root:
#   docker build -f deploy/e2e-container/Dockerfile -t ghcr.io/dafuga/harness-e2e:1.0.0 .

FROM oven/bun:1.2.18-slim AS bun-runtime

FROM oven/bun:1.2.18-slim AS gate-builder
WORKDIR /build
COPY package.json bun.lock ./
COPY packages/e2e-gate/package.json packages/e2e-gate/package.json
COPY packages/e2e-gate/src packages/e2e-gate/src
RUN bun install --cwd packages/e2e-gate --production --network-concurrency 1 \
 && bun build \
      packages/e2e-gate/src/cli/e2eGateCli.ts \
      packages/e2e-gate/src/cli/e2eBudgetCli.ts \
      packages/e2e-gate/src/cli/e2eEntrypointCli.ts \
      --target bun --outdir /opt/harness-e2e

FROM debian:bookworm-slim@sha256:734a72b3d6142a71993b4bc580ca01d8ca687f77a2c422d96a961d3376b179bc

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
      ca-certificates curl dbus ffmpeg fonts-liberation fonts-noto-cjk \
      fonts-noto-color-emoji git gnupg xauth xvfb xz-utils \
 && rm -rf /var/lib/apt/lists/*

# Install pinned Node 22 LTS from NodeSource.
RUN install -d -m 0755 /etc/apt/keyrings \
 && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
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
 && npm install --no-save --prefix /opt/playwright "playwright@${PLAYWRIGHT_VERSION}" \
 && /opt/playwright/node_modules/.bin/playwright install --with-deps chromium webkit firefox \
 && chmod -R a+rX /ms-playwright \
 && rm -rf /var/lib/apt/lists/* /root/.npm /tmp/*

# Install Harness E2E Gate standalone bundles and CLI wrappers.
COPY --from=gate-builder /opt/harness-e2e /opt/harness-e2e
RUN printf '#!/bin/sh\nexec bun /opt/harness-e2e/e2eGateCli.js "$@"\n' > /usr/local/bin/e2e-gate \
 && printf '#!/bin/sh\nexec bun /opt/harness-e2e/e2eBudgetCli.js "$@"\n' > /usr/local/bin/e2e-budget-gate \
 && printf '#!/bin/sh\nexec bun /opt/harness-e2e/e2eEntrypointCli.js "$@"\n' > /usr/local/bin/e2e-entrypoint \
 && chmod 0755 /usr/local/bin/e2e-gate /usr/local/bin/e2e-budget-gate /usr/local/bin/e2e-entrypoint

# Non-root user matching Harness container security conventions (10001:10001).
RUN groupadd --gid 10001 e2e \
 && useradd --uid 10001 --gid 10001 --no-create-home --home-dir /tmp/e2e-home --shell /bin/sh e2e \
 && mkdir -p /workspace /artifacts /cache/bun /tmp/e2e-home \
 && chown -R 10001:10001 /workspace /artifacts /cache/bun /tmp/e2e-home

USER 10001:10001
WORKDIR /workspace

ENTRYPOINT ["/usr/local/bin/e2e-entrypoint"]
