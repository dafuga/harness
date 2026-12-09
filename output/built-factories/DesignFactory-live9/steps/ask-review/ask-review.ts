function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function present(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (typeof v === "object") return Object.keys(v as Record<string, unknown>).length > 0;
  return true;
}

function refId(v: unknown, keys: string[]): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return String(v);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of keys) {
      const x = o[k];
      if (typeof x === "string" && x.trim()) return x.trim();
      if (typeof x === "number") return String(x);
    }
  }
  return "";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errCode(e: unknown): string {
  if (e && typeof e === "object" && typeof (e as { code?: unknown }).code === "string") {
    return (e as { code: string }).code;
  }
  return "";
}

export async function executeAskReview(
  input: Record<string, unknown>,
  deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  const src = input && typeof input === "object" ? input : {};
  const commit = src["commit"];
  const trackerItem = src["trackerItem"];

  if (!present(trackerItem)) {
    throw fail("E_NO_TRACKER_ITEM", "trackerItem is required to ask for review");
  }
  if (!present(commit)) {
    throw fail("E_REVIEW_REQUEST_FAILED", "commit is required to ask for review");
  }

  const commitId = refId(commit, ["sha", "id", "hash", "commit"]);
  const itemId = refId(trackerItem, ["id", "key", "ref", "trackerItem"]);
  if (!itemId) {
    throw fail("E_NO_TRACKER_ITEM", "trackerItem has no usable identifier");
  }

  const mock = src["mock"] === true || src["mode"] === "mock";
  const body =
    "Review requested for commit " + (commitId || JSON.stringify(commit)) + " on " + itemId + ".";
  const request: Record<string, unknown> = {
    item: itemId,
    trackerItem: itemId,
    commit: commitId || commit,
    body,
    kind: "review-request",
  };
  if (mock) request["mock"] = true;

  const maxAttempts = 3;
  const backoffMs = 1000;
  let lastMessage = "tracker comment failed";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const reply = (await deps.tracker("comment", request)) || {};
      const r = reply as Record<string, unknown>;
      const commentId =
        typeof r["id"] === "string" || typeof r["id"] === "number"
          ? r["id"]
          : typeof r["commentId"] === "string" || typeof r["commentId"] === "number"
            ? r["commentId"]
            : null;
      return {
        "review-request": {
          trackerItem: itemId,
          commit: commitId || commit,
          commentId,
          body,
          status: "requested",
          mock,
        },
      };
    } catch (e) {
      const code = errCode(e);
      if (code === "E_PAID_CALL_IN_MOCK") {
        throw fail("E_PAID_CALL_IN_MOCK", "paid call refused in mock mode");
      }
      if (code === "E_NO_TRACKER_ITEM") {
        throw fail("E_NO_TRACKER_ITEM", "tracker item not found");
      }
      lastMessage = e instanceof Error ? e.message : lastMessage;
      if (attempt < maxAttempts) await sleep(backoffMs);
    }
  }

  // failurePolicy: stop — no further work, surface the failure.
  throw fail(
    "E_REVIEW_REQUEST_FAILED",
    "review request failed after " + maxAttempts + " attempts: " + lastMessage
  );
}