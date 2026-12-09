type Deps = { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> };

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function present(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  return true;
}

function refId(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return String(v);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["id", "key", "sha", "hash", "number"]) {
      if (present(o[k])) return String(o[k]);
    }
  }
  return "";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function executeAskReview(
  input: Record<string, unknown>,
  deps: Deps
): Promise<Record<string, unknown>> {
  const src = input ?? {};
  if (!present(src.trackerItem) || !refId(src.trackerItem)) {
    throw fail("E_NO_TRACKER_ITEM", "trackerItem is required to ask for review");
  }
  if (!present(src.commit) || !refId(src.commit)) {
    throw fail("E_REVIEW_REQUEST_FAILED", "commit is required to ask for review");
  }
  const commit = refId(src.commit);
  const trackerItem = refId(src.trackerItem);
  const body = `Review requested for commit ${commit}`;

  const maxAttempts = 3;
  const backoffMs = 1000;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const reply = (await deps.tracker("comment", {
        item: trackerItem,
        trackerItem,
        commit,
        body,
      })) ?? {};
      const commentId = present(reply.id)
        ? reply.id
        : present(reply.commentId)
        ? reply.commentId
        : null;
      return {
        "review-request": {
          trackerItem,
          commit,
          commentId,
          body,
          status: "requested",
        },
      };
    } catch (err) {
      lastErr = err;
      const code = (err as { code?: unknown } | null)?.code;
      if (code === "E_PAID_CALL_IN_MOCK") throw err;
      if (attempt < maxAttempts) await sleep(backoffMs);
    }
  }
  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw fail("E_REVIEW_REQUEST_FAILED", `Review request failed after ${maxAttempts} attempts: ${msg}`);
}