type Deps = { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> };

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(() => resolve(), ms);
  });
}

function itemId(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    for (const k of ["id", "key", "item", "number"]) {
      const v = o[k];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number") return String(v);
    }
  }
  return "";
}

function commitId(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    for (const k of ["commit", "sha", "id", "hash"]) {
      const v = o[k];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
  }
  return "";
}

export async function executeAskReview(
  input: Record<string, unknown>,
  deps: Deps
): Promise<Record<string, unknown>> {
  const item = itemId(input ? input.trackerItem : undefined);
  if (!item) {
    throw fail("E_NO_TRACKER_ITEM", "trackerItem is required to ask for review");
  }
  const commit = commitId(input ? input.commit : undefined);
  if (!commit) {
    throw fail("E_REVIEW_REQUEST_FAILED", "commit is required to ask for review");
  }

  const body = "Review requested for commit " + commit;
  const maxAttempts = 3;
  const backoffMs = 1000;
  let lastMessage = "tracker comment failed";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const reply = await deps.tracker("comment", { item, body });
      if (reply && (reply as Record<string, unknown>).ok === false) {
        lastMessage = "tracker rejected the review comment";
      } else {
        const replyItem =
          reply && typeof (reply as Record<string, unknown>).item === "string"
            ? ((reply as Record<string, unknown>).item as string)
            : item;
        return {
          "review-request": {
            item: replyItem,
            commit,
            body,
            requested: true,
          },
        };
      }
    } catch (err) {
      const code = err && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
      if (code === "E_PAID_CALL_IN_MOCK") {
        throw fail("E_PAID_CALL_IN_MOCK", "paid call refused in mock mode");
      }
      lastMessage = err instanceof Error ? err.message : "tracker comment failed";
    }
    if (attempt < maxAttempts) {
      await sleep(backoffMs);
    }
  }

  throw fail(
    "E_REVIEW_REQUEST_FAILED",
    "review request failed after " + maxAttempts + " attempts: " + lastMessage
  );
}