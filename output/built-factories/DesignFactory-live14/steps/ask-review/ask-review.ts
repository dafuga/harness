type Deps = { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> };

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

function idOf(v: unknown, keys: string[]): string {
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of keys) {
      const x = o[k];
      if (typeof x === "string" && x.trim()) return x.trim();
      if (typeof x === "number") return String(x);
    }
  }
  return String(v);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function executeAskReview(
  input: Record<string, unknown>,
  deps: Deps
): Promise<Record<string, unknown>> {
  const commit = input ? input["commit"] : undefined;
  const trackerItem = input ? input["trackerItem"] : undefined;

  if (!present(trackerItem)) {
    throw fail("E_NO_TRACKER_ITEM", "trackerItem is required to ask for review");
  }
  if (!present(commit)) {
    throw fail("E_REVIEW_REQUEST_FAILED", "commit is required to ask for review");
  }

  const commitId = idOf(commit, ["sha", "id", "hash", "commit"]);
  const itemId = idOf(trackerItem, ["id", "key", "number", "trackerItem"]);
  const body = `Review requested for commit ${commitId}`;

  const maxAttempts = 3;
  const backoffMs = 1000;
  let reply: Record<string, unknown> | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      reply = await deps.tracker("comment", {
        trackerItem,
        item: itemId,
        commit,
        body,
      });
      break;
    } catch (err) {
      const code = err && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
      if (code === "E_PAID_CALL_IN_MOCK") {
        throw fail("E_PAID_CALL_IN_MOCK", "paid call refused in mock mode");
      }
      if (attempt === maxAttempts) {
        // failurePolicy: stop
        throw fail("E_REVIEW_REQUEST_FAILED", "tracker comment failed after " + maxAttempts + " attempts");
      }
      await sleep(backoffMs);
    }
  }

  const r = reply || {};
  const reviewRequest: Record<string, unknown> = {
    trackerItem: itemId,
    commit: commitId,
    body,
    status: "requested",
    commentId: r["id"] ?? r["commentId"] ?? null,
  };
  return { "review-request": reviewRequest };
}