FROM debian:bookworm-slim@sha256:734a72b3d6142a71993b4bc580ca01d8ca687f77a2c422d96a961d3376b179bc AS desktop

# Pin the signed APT indices as well as the browser packages. Update both together.
# DOWNLOAD_KBPS caps the package download so a build never fills a home connection.
ARG DOWNLOAD_KBPS=10000
RUN rm -f /etc/apt/sources.list.d/debian.sources \
 && printf '%s\n' \
      'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian/20261120T000000Z/ bookworm main' \
      'deb [check-valid-until=no] http://snapshot.debian.org/archive/debian-security/20261120T000000Z/ bookworm-security main' \
      > /etc/apt/sources.list \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="$DOWNLOAD_KBPS" update \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="$DOWNLOAD_KBPS" \
      install --yes --no-install-recommends \
      ca-certificates fonts-liberation fonts-noto-color-emoji \
      fonts-noto-cjk novnc openbox socat tigervnc-standalone-server \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --gid 10001 browser \
 && useradd --uid 10001 --gid 10001 --no-create-home --home-dir /profile --shell /usr/sbin/nologin browser \
 && mkdir /profile && chown browser:browser /profile && chmod 700 /profile

# The mode is set here because a checkout made under a strict umask is not readable by others.
COPY --chmod=0755 entrypoint.sh /opt/browser/entrypoint.sh

FROM desktop AS protected-chrome
# Full Chrome and the light browser open the same profile, so they are always the same version. Update them together.
# The package checksum comes from Google's signed stable Packages index, the light one from Chrome for Testing.
ARG CHROME_VERSION=158.0.8127.88
RUN test "$(dpkg --print-architecture)" = arm64 \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="$DOWNLOAD_KBPS" update \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="$DOWNLOAD_KBPS" \
      install --yes --no-install-recommends \
      at-spi2-core dbus gir1.2-atspi-2.0 python3-gi python3-cryptography python3-pil wget wmctrl x11-utils \
 && wget --quiet --timeout=30 --tries=3 --limit-rate="${DOWNLOAD_KBPS}k" -O /tmp/google-chrome.deb \
      https://dl.google.com/linux/chrome/deb/pool/main/g/google-chrome-stable/google-chrome-stable_${CHROME_VERSION}-1_arm64.deb \
 && printf '%s  %s\n' '6c7439981240ba7fb05c3534b4aa3ea3104ce388f300c2bbdf66884f8c554098' /tmp/google-chrome.deb | sha256sum --check \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="$DOWNLOAD_KBPS" \
      install --yes --no-install-recommends /tmp/google-chrome.deb \
 && rm -f /tmp/google-chrome.deb /etc/apt/sources.list.d/google-chrome.list \
 && rm -rf /var/lib/apt/lists/*
RUN wget --quiet --timeout=30 --tries=3 --limit-rate="${DOWNLOAD_KBPS}k" -O /tmp/light.zip \
      "https://storage.googleapis.com/chrome-for-testing-public/${CHROME_VERSION}/linux-arm64/chrome-headless-shell-linux-arm64.zip" \
 && printf '%s  %s\n' '9f89b7ef6574e4bbf6ddda9f17f1fab5626e93d6f7d852653232d0d3554df975' /tmp/light.zip | sha256sum --check \
 && python3 -m zipfile -e /tmp/light.zip /opt \
 && mv /opt/chrome-headless-shell-linux-arm64 /opt/light-browser \
 && chmod -R a+rX /opt/light-browser && chmod 0755 /opt/light-browser/chrome-headless-shell \
 && rm /tmp/light.zip \
 && google-chrome-stable --version | grep -qwF "$CHROME_VERSION" \
 && /opt/light-browser/chrome-headless-shell --version | grep -qwF "$CHROME_VERSION"
COPY --chmod=0644 protected-chrome-policy.json /etc/opt/chrome/policies/managed/harness.json
COPY --chmod=0644 protected-chrome-health.py /opt/browser/protected-chrome-health.py
COPY --chmod=0644 protected-profile.py protected_profile_archive.py /opt/browser/
COPY --chmod=0644 light-browser.py light_browser_input.py /opt/browser/
COPY --chmod=0644 browser_view_server.py full-browser-view.py full_browser_screen.py /opt/browser/
COPY --chmod=0755 protected-entrypoint.sh /opt/browser/protected-entrypoint.sh
ENV HOME=/tmp/protected/home XDG_CONFIG_HOME=/tmp/protected/home/.config XDG_CACHE_HOME=/tmp/cache DISPLAY=:99 \
    DBUS_SESSION_BUS_ADDRESS=unix:path=/tmp/harness-chrome-session/bus ACCESSIBILITY_ENABLED=1 \
    PROFILE_VERSION=${CHROME_VERSION}
USER 10001:10001
ENTRYPOINT ["/bin/bash", "/opt/browser/protected-entrypoint.sh"]

# The X adapter uses the default target and its existing Chromium profile.
FROM desktop AS chromium
RUN apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="$DOWNLOAD_KBPS" update \
 && apt-get -o Acquire::Retries=3 -o Acquire::http::Dl-Limit="$DOWNLOAD_KBPS" \
      install --yes --no-install-recommends chromium=156.0.8078.79-1~deb12u1 \
 && rm -rf /var/lib/apt/lists/*
RUN install -d -m 0755 /etc/chromium/policies /etc/chromium/policies/managed
COPY --chmod=0644 managed-browser-policy.json /etc/chromium/policies/managed/harness.json
USER 10001:10001
ENTRYPOINT ["/bin/bash", "/opt/browser/entrypoint.sh"]
