function fail(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof setTimeout === "function") {
      setTimeout(() => resolve(), ms);
    } else {
      resolve();
    }
  });
}

function itemId(item: unknown): string {
  if (typeof item === "string") return item.trim();
  if (typeof item === "number") return String(item);
  if (item && typeof item === "object") {
    const o = item as Record<string, unknown>;
    const v = o.id ?? o.key ?? o.ref ?? o.url;
    if (typeof v === "string" || typeof v === "number") return String(v).trim();
  }
  return "";
}

export async function executeAskReview(
  input: Record<string, unknown>,
  deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  const src = input && typeof input === "object" ? input : {};
  const trackerItem = itemId(src.trackerItem);
  if (!trackerItem) {
    throw fail("E_NO_TRACKER_ITEM", "trackerItem is required to ask for review");
  }
  const commitRaw = src.commit;
  const commit =
    typeof commitRaw === "string"
      ? commitRaw.trim()
      : commitRaw && typeof commitRaw === "object"
      ? String(
          (commitRaw as Record<string, unknown>).commit ??
            (commitRaw as Record<string, unknown>).sha ??
            (commitRaw as Record<string, unknown>).id ??
            ""
        ).trim()
      : "";
  if (!commit) {
    throw fail("E_REVIEW_REQUEST_FAILED", "commit is required to ask for review");
  }

  const mock = src.mock === true || src.mode === "mock";
  const body = `Review requested for commit ${commit}.`;
  const request: Record<string, unknown> = {
    item: trackerItem,
    trackerItem,
    commit,
    body,
    kind: "review-request",
  };
  if (mock) request.mock = true;

  const maxAttempts = 3;
  const backoffMs = 1000;
  let reply: Record<string, unknown> | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      reply = await deps.tracker("comment", request);
      break;
    } catch (e) {
      const code = e && typeof e === "object" ? (e as { code?: unknown }).code : undefined;
      if (code === "E_PAID_CALL_IN_MOCK" || code === "E_NO_TRACKER_ITEM") {
        throw fail(String(code), (e as Error).message || String(code));
      }
      if (attempt >= maxAttempts) {
        throw fail(
          "E_REVIEW_REQUEST_FAILED",
          `tracker comment failed after ${maxAttempts} attempts`
        );
      }
      await pause(backoffMs);
    }
  }

  const r = reply && typeof reply === "object" ? reply : {};
  const commentId = r.id ?? r.commentId ?? r.comment ?? null;
  const url = r.url ?? null;

  return {
    "review-request": {
      trackerItem,
      commit,
      commentId,
      url,
      status: "requested",
    },
  };
}