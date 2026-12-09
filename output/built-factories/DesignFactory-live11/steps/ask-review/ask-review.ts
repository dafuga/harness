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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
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

  const commitRef =
    typeof commit === "string"
      ? commit
      : String(((commit as Record<string, unknown>)["sha"] ?? (commit as Record<string, unknown>)["id"] ?? JSON.stringify(commit)));
  const body = "Review requested for commit " + commitRef;

  const maxAttempts = 3;
  const backoffMs = 1000;
  let lastMessage = "unknown failure";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const reply = await deps.tracker("comment", {
        trackerItem,
        commit,
        body,
        kind: "review-request",
      });
      const r = reply && typeof reply === "object" ? reply : {};
      return {
        "review-request": {
          trackerItem,
          commit,
          body,
          status: "requested",
          commentId: r["id"] ?? r["commentId"] ?? null,
          result: r,
        },
      };
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === "E_PAID_CALL_IN_MOCK") {
        throw fail("E_PAID_CALL_IN_MOCK", "paid call refused in mock mode");
      }
      lastMessage = err instanceof Error ? err.message : String(err);
      if (attempt < maxAttempts) {
        await sleep(backoffMs);
      }
    }
  }

  throw fail(
    "E_REVIEW_REQUEST_FAILED",
    "tracker comment failed after " + maxAttempts + " attempts: " + lastMessage
  );
}