function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function getHeader(headers: unknown, targetName: string): string | null {
  if (!isRecord(headers)) {
    return null;
  }
  const normalizedTarget = targetName.toLowerCase();
  for (const [key, val] of Object.entries(headers)) {
    if (key.toLowerCase() === normalizedTarget) {
      const str = getNonEmptyString(val);
      if (str !== null) {
        return str;
      }
      if (Array.isArray(val) && val.length > 0) {
        const first = getNonEmptyString(val[0]);
        if (first !== null) {
          return first;
        }
      }
    }
  }
  return null;
}

function extractOrigin(rawUrl: string): string | null {
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]+)/.exec(rawUrl.trim());
  if (!match) {
    return null;
  }
  const scheme = match[1].toLowerCase();
  const authority = match[2].toLowerCase();
  if (scheme !== "http" && scheme !== "https") {
    return null;
  }
  return `${scheme}://${authority}`;
}

function resolveExpectedOrigin(request: Record<string, unknown>): string | null {
  const urlValue = getNonEmptyString(request.url);
  if (urlValue !== null) {
    const fromUrl = extractOrigin(urlValue);
    if (fromUrl !== null) {
      return fromUrl;
    }
  }
  const hostHeader =
    getHeader(request.headers, "x-forwarded-host") ??
    getHeader(request.headers, "host");
  if (hostHeader !== null) {
    const protoHeader = getHeader(request.headers, "x-forwarded-proto");
    const proto =
      protoHeader !== null && (protoHeader.toLowerCase() === "http" || protoHeader.toLowerCase() === "https")
        ? protoHeader.toLowerCase()
        : "https";
    return `${proto}://${hostHeader.toLowerCase()}`;
  }
  return null;
}

function enforceSameOrigin(request: Record<string, unknown>): void {
  const secFetchSite = getHeader(request.headers, "sec-fetch-site");
  if (secFetchSite !== null && secFetchSite.toLowerCase() === "cross-site") {
    fail("CROSS_ORIGIN_FORBIDDEN", "Cross-site request is forbidden.");
  }

  const rawOrigin =
    getHeader(request.headers, "origin") ??
    getNonEmptyString(request.origin);
  const rawReferer = getHeader(request.headers, "referer");
  const expectedOrigin = resolveExpectedOrigin(request);

  if (rawOrigin !== null) {
    if (rawOrigin.toLowerCase() === "null") {
      fail("CROSS_ORIGIN_FORBIDDEN", "Opaque origin is forbidden.");
    }
    const parsedOrigin = extractOrigin(rawOrigin);
    if (parsedOrigin === null) {
      fail("CROSS_ORIGIN_FORBIDDEN", "Malformed request origin.");
    }
    if (expectedOrigin !== null && parsedOrigin !== expectedOrigin) {
      fail("CROSS_ORIGIN_FORBIDDEN", "Request origin does not match expected origin.");
    }
    return;
  }

  if (rawReferer !== null) {
    const parsedRefererOrigin = extractOrigin(rawReferer);
    if (parsedRefererOrigin === null) {
      fail("CROSS_ORIGIN_FORBIDDEN", "Malformed request referer.");
    }
    if (expectedOrigin !== null && parsedRefererOrigin !== expectedOrigin) {
      fail("CROSS_ORIGIN_FORBIDDEN", "Request referer does not match expected origin.");
    }
    return;
  }

  if (expectedOrigin !== null) {
    fail("CROSS_ORIGIN_FORBIDDEN", "Missing Origin or Referer header for same-origin check.");
  }
}

function resolveVerifiedOwnerId(request: Record<string, unknown>): string {
  const session = request.session;
  if (!isRecord(session)) {
    fail("UNAUTHENTICATED", "Request lacks a verified session.");
  }
  if (session.verified === false) {
    fail("UNAUTHENTICATED", "Session is not verified.");
  }

  let resolvedOwnerId: string | null =
    getNonEmptyString(session.ownerId) ??
    getNonEmptyString(session.userId) ??
    getNonEmptyString(session.sub);

  if (resolvedOwnerId === null && isRecord(session.user)) {
    resolvedOwnerId =
      getNonEmptyString(session.user.ownerId) ??
      getNonEmptyString(session.user.id) ??
      getNonEmptyString(session.user.userId);
  }

  if (resolvedOwnerId === null) {
    fail("UNAUTHENTICATED", "Verified session does not contain an ownerId.");
  }

  return resolvedOwnerId;
}

export async function executeVerifyRequest(
  input: Record<string, unknown>
): Promise<Record<string, unknown>> {
  let ownerId = "";

  if (!isRecord(input) || !isRecord(input.request)) {
    fail("UNAUTHENTICATED", "Missing required request input.");
  }

  const request = input.request;
  enforceSameOrigin(request);
  ownerId = resolveVerifiedOwnerId(request);

  return { ownerId };
}
