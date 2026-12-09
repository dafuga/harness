function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function toRef(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return String(v);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["id", "key", "sha", "hash", "commit", "item"]) {
      const x = o[k];
      if (typeof x === "string" && x.trim()) return x.trim();
      if (typeof x === "number") return String(x);
    }
  }
  return "";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof setTimeout === "function") setTimeout(() => resolve(), ms);
    else resolve();
  });
}

export async function executeAskReview(
  input: Record<string, unknown>,
  deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  const src = input ?? {};
  const item = toRef(src["trackerItem"]);
  if (!item) {
    throw fail("E_NO_TRACKER_ITEM", "trackerItem is required to ask for review");
  }
  const commit = toRef(src["commit"]);
  if (!commit) {
    throw fail("E_REVIEW_REQUEST_FAILED", "commit is required to ask for review");
  }

  const body = "Review requested for commit " + commit;
  const maxAttempts = 3;
  const backoffMs = 1000;
  let lastMessage = "unknown error";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const reply = (await deps.tracker("comment", { item, body })) ?? {};
      const replyItem = typeof reply["item"] === "string" && reply["item"] ? (reply["item"] as string) : item;
      return {
        "review-request": {
          item: replyItem,
          commit,
          body,
          ok: reply["ok"] !== false,
        },
      };
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === "E_PAID_CALL_IN_MOCK") {
        throw fail("E_PAID_CALL_IN_MOCK", "paid call refused in mock mode");
      }
      lastMessage = err instanceof Error ? err.message : String(err);
      if (attempt < maxAttempts) await sleep(backoffMs);
    }
  }
  throw fail(
    "E_REVIEW_REQUEST_FAILED",
    "tracker comment failed after " + maxAttempts + " attempts: " + lastMessage
  );
}