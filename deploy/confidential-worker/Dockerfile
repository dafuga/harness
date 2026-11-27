FROM rust:1.99.0-bookworm@sha256:114c7a4425406451c2866b6aafe69fe29b1b298832db1277d411ac73c82d04d6 AS rust
RUN rustup component add rustfmt clippy && rustup target add wasm32-unknown-unknown
# Only manifests from the reviewed public toolchain revision enter this context.
WORKDIR /deps
COPY Cargo.toml Cargo.lock ./
COPY crates/impact-kernel/Cargo.toml crates/impact-kernel/Cargo.toml
RUN mkdir -p crates/impact-kernel/src && touch crates/impact-kernel/src/lib.rs \
    && cargo fetch --locked && mkdir -p /opt/cache/cargo && cp -r "$CARGO_HOME/registry" /opt/cache/cargo/

# Node 22 Bookworm, linux/amd64.
FROM node@sha256:81ad3f93f122008a146891525948c689cfd8e9ff9f8cb8445cc95991d7a0251c
COPY --from=rust /usr/local/rustup /opt/rustup
COPY --from=rust /usr/local/cargo/bin/ /usr/local/bin/
COPY --from=rust /opt/cache/cargo /opt/cache/cargo
ENV RUSTUP_HOME=/opt/rustup RUSTUP_TOOLCHAIN=1.99.0 PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
RUN apt-get -o Acquire::http::Dl-Limit=10000 update && apt-get -o Acquire::http::Dl-Limit=10000 install -y --no-install-recommends \
    xvfb xauth ffmpeg git git-lfs python3 build-essential libgtk-3-0 \
    && rm -rf /var/lib/apt/lists/* && npm install --global --no-audit --no-fund bun@1.2.18
WORKDIR /opt/deps
COPY manifests/ ./
RUN bun install --frozen-lockfile --ignore-scripts \
    && node node_modules/@playwright/test/cli.js install --with-deps chromium \
    && mkdir -p /opt/cache/bun/install && cp -r /root/.bun/install/cache /opt/cache/bun/install/ \
    && chmod -R a+rX /opt/cache /opt/browsers && rm -rf /opt/deps /root/.bun
COPY --chmod=0555 check.sh /usr/local/bin/confidential-check
USER 65532:65532
ENTRYPOINT ["/usr/local/bin/confidential-check"]
