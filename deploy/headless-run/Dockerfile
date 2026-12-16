FROM oven/bun:1.2.18-slim

ARG APT_DL_LIMIT_KB=10240

USER root
RUN apt-get -o "Acquire::http::Dl-Limit=${APT_DL_LIMIT_KB}" \
    -o "Acquire::https::Dl-Limit=${APT_DL_LIMIT_KB}" update \
 && apt-get -o "Acquire::http::Dl-Limit=${APT_DL_LIMIT_KB}" \
    -o "Acquire::https::Dl-Limit=${APT_DL_LIMIT_KB}" install -y --no-install-recommends \
    ca-certificates chromium dbus ffmpeg fonts-liberation git nodejs xauth xvfb \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace
