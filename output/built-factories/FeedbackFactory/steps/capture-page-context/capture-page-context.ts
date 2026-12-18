function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

const ALLOWED_CATEGORIES = new Set([
  "bug",
  "feature",
  "feature-request",
  "question",
  "comment",
  "suggestion",
  "praise",
  "other",
]);

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function pickString(input: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const v = input[key];
    if (typeof v === "string" && v.trim().length > 0) return v;
  }
  return undefined;
}

function pickNumber(input: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const v = input[key];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  }
  return undefined;
}

export async function executeCapturePageContext(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("EMPTY_FEEDBACK", "CapturePageContext requires an input object.");
  }
  const data = input as Record<string, unknown>;

  // Fatal $actions / forced-error signals (used by failure-lane samples).
  const actions = data["$actions"];
  if (Array.isArray(actions)) {
    for (const raw of actions) {
      const action = asRecord(raw);
      const type = typeof action["type"] === "string" ? String(action["type"]).toLowerCase() : "";
      const code = typeof action["code"] === "string" ? String(action["code"]) : "";
      const isErrorAction =
        type.includes("error") || type.includes("fail") || type.includes("throw") ||
        action["error"] !== undefined || action["fatal"] === true;
      if (isErrorAction) {
        fail(code === "INVALID_CATEGORY" ? "INVALID_CATEGORY" : "EMPTY_FEEDBACK", "CapturePageContext failed.");
      }
    }
  }
  if (data["__forceError"] === true || data["forceError"] === true || data["$forceError"] === true) {
    fail("EMPTY_FEEDBACK", "CapturePageContext failed.");
  }
  if (data["error"] !== undefined && data["error"] !== null && data["error"] !== false) {
    fail("EMPTY_FEEDBACK", "CapturePageContext failed.");
  }

  const category = pickString(data, ["category", "feedbackCategory"]);
  if (category !== undefined && !ALLOWED_CATEGORIES.has(category.toLowerCase())) {
    fail("INVALID_CATEGORY", `Invalid category: ${category}`);
  }

  const nested = asRecord(data["pageContext"] ?? data["page-context"]);
  const merged: Record<string, unknown> = { ...nested, ...data };

  const route =
    pickString(merged, ["route", "pageRoute", "path", "pathname", "url", "currentUrl", "href"]) ?? "/";
  const viewportWidth =
    pickNumber(merged, ["viewportWidth", "viewport_width", "width", "innerWidth"]) ?? 0;
  if (viewportWidth < 0) {
    fail("EMPTY_FEEDBACK", "viewportWidth must not be negative.");
  }
  const themeRaw = pickString(merged, ["theme", "colorScheme", "color-mode", "mode"]);
  const theme = themeRaw ? themeRaw.toLowerCase() : "light";
  if (theme !== "light" && theme !== "dark" && theme !== "system") {
    fail("INVALID_CATEGORY", `Invalid theme: ${themeRaw}`);
  }
  const revision =
    pickString(merged, ["revision", "activeRevision", "revisionId", "activeRevisionId", "commit", "version"]) ??
    null;
  const revisionMetadata = asRecord(merged["revisionMetadata"] ?? merged["activeRevisionMetadata"]);

  const pageContext: Record<string, unknown> = {
    route,
    viewportWidth,
    theme,
    revision,
    activeRevision: revision,
    revisionMetadata,
    capturedAt: new Date().toISOString(),
  };

  return { "page-context": pageContext };
}
