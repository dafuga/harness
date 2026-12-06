ARG NODE_IMAGE=node@sha256:5f07e73c8822c93b47ee85fa5e228d7f7b45d3107f8c749f97da46e472efbf91
FROM ${NODE_IMAGE}

ARG DOWNLOAD_KBPS=10000
ARG CLAUDE_CODE_VERSION=2.1.337

RUN apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="$DOWNLOAD_KBPS" update -qq \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="$DOWNLOAD_KBPS" \
      install -y --no-install-recommends ca-certificates curl git jq \
 && rm -rf /var/lib/apt/lists/* \
 && npm install --global --no-audit --no-fund --allow-scripts=@anthropic-ai/claude-code "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
 && groupadd --gid 10001 mythos \
 && useradd --uid 10001 --gid 10001 --create-home --home-dir /home/mythos --shell /bin/bash mythos \
 && mkdir -p /workspace /opt/mythos \
 && chown mythos:mythos /workspace

COPY entrypoint.mjs /opt/mythos/entrypoint.mjs
RUN chmod 0755 /opt/mythos/entrypoint.mjs

ENV HOME=/home/mythos
USER 10001:10001
WORKDIR /workspace

ENTRYPOINT ["sleep", "infinity"]
