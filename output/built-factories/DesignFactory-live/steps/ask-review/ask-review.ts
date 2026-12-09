type Json = Record<string, unknown>;

const MAX_ATTEMPTS = 3;
const BACKOFF_MS = 1000;

interface CodedError extends Error {
  code: string;
  failurePolicy?: string;
  details?: unknown;
}

function fail(code: string, message: string, extra?: Json): never {
  const err = new Error(message) as CodedError;
  err.code = code;
  if (extra) {
    if (typeof extra.failurePolicy === "string") err.failurePolicy = extra.failurePolicy;
    if ("details" in extra) err.details = extra.details;
  }
  throw err;
}

function isPresent(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (typeof v === "object") return Object.keys(v as Json).length > 0;
  return true;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMockMode(input: Json): boolean {
  const env: Json = ((globalThis as any).process && (globalThis as any).process.env) || {};
  const flag = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : v);
  if (input.mock === false || flag(input.mode) === "live") return false;
  if (input.mock === true || flag(input.mode) === "mock") return true;
  const envMode = flag(env.DESIGNFACTORY_MODE ?? env.ADAPTER_MODE ?? env.MODE);
  if (envMode === "live" || envMode === "real") return false;
  return true; // safe default: mock
}

function commitId(commit: unknown): string {
  if (typeof commit === "string") return commit.trim();
  if (commit && typeof commit === "object") {
    const c = commit as Json;
    for (const k of ["sha", "hash", "id", "oid"]) {
      if (typeof c[k] === "string" && (c[k] as string).trim()) return (c[k] as string).trim();
    }
  }
  return "";
}

function itemId(item: unknown): string {
  if (typeof item === "string") return item.trim();
  if (item && typeof item === "object") {
    const t = item as Json;
    for (const k of ["id", "key", "number", "ref"]) {
      if (t[k] !== undefined && t[k] !== null && String(t[k]).trim()) return String(t[k]).trim();
    }
    if (typeof t.url === "string") return t.url;
  }
  return "";
}

function itemUrl(item: unknown): string {
  if (typeof item === "string") return /^[a-z][a-z0-9+.-]*:\/\//i.test(item) ? item : "";
  if (item && typeof item === "object") {
    const u = (item as Json).url;
    if (typeof u === "string") return u.trim();
  }
  return "";
}

function isRealTracker(item: unknown): boolean {
  const url = itemUrl(item);
  const m = /^https?:\/\/([^/:?#]+)/i.exec(url);
  if (!m) return false;
  const host = m[1].toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return false;
  if (host.endsWith(".fake") || host.endsWith(".local") || host.endsWith(".test")) return false;
  return true;
}

// Local fake tracker used in mock mode.
const fakeTracker: { comments: Json[] } = { comments: [] };

async function postToFakeTracker(item: unknown, comment: Json): Promise<Json> {
  const id = itemId(item);
  const forced =
    item && typeof item === "object" && (item as Json).simulateFailure === true;
  if (forced || /fail/i.test(id)) {
    throw new Error("fake tracker rejected tracker:comment for " + id);
  }
  const record: Json = {
    commentId: "fake-comment-" + (fakeTracker.comments.length + 1),
    trackerItem: id,
    ...comment,
  };
  fakeTracker.comments.push(record);
  return record;
}

async function postToRealTracker(item: unknown, comment: Json): Promise<Json> {
  const f = (globalThis as any).fetch;
  if (typeof f !== "function") throw new Error("fetch unavailable");
  const base = itemUrl(item).replace(/\/+$/, "");
  const res = await f(base + "/comments", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(comment),
  });
  if (!res || !res.ok) throw new Error("tracker responded with status " + (res && res.status));
  let body: Json = {};
  try {
    body = (await res.json()) as Json;
  } catch {
    body = {};
  }
  return { commentId: body.id ?? body.commentId ?? null, trackerItem: itemId(item), ...comment };
}

export async function executeAskReview(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const inp: Json = input && typeof input === "object" ? input : {};
  const { commit, trackerItem } = inp;

  if (!isPresent(trackerItem) || !itemId(trackerItem)) {
    fail("E_NO_TRACKER_ITEM", "trackerItem is required to ask for review", { failurePolicy: "stop" });
  }
  const sha = commitId(commit);
  if (!isPresent(commit) || !sha) {
    fail("E_REVIEW_REQUEST_FAILED", "commit is required to ask for review", { failurePolicy: "stop" });
  }

  const mock = isMockMode(inp);
  if (mock && isRealTracker(trackerItem)) {
    fail("E_PAID_CALL_IN_MOCK", "refusing to call a real tracker in mock mode", { failurePolicy: "stop" });
  }

  const message =
    commit && typeof commit === "object" && typeof (commit as Json).message === "string"
      ? ((commit as Json).message as string)
      : "";
  const comment: Json = {
    type: "tracker:comment",
    kind: "review-request",
    body:
      "Review requested for commit " + sha + (message ? " (" + message.split("\n")[0] + ")" : ""),
    commit: sha,
  };

  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const posted = mock
        ? await postToFakeTracker(trackerItem, comment)
        : await postToRealTracker(trackerItem, comment);
      return {
        "review-request": {
          status: "requested",
          commit: sha,
          trackerItem: itemId(trackerItem),
          commentId: posted.commentId ?? null,
          mock,
          attempts: attempt,
        },
      };
    } catch (e) {
      lastError = e;
      if (attempt < MAX_ATTEMPTS) await sleep(BACKOFF_MS);
    }
  }

  fail(
    "E_REVIEW_REQUEST_FAILED",
    "tracker comment failed after " + MAX_ATTEMPTS + " attempts: " +
      (lastError instanceof Error ? lastError.message : String(lastError)),
    { failurePolicy: "stop", details: { attempts: MAX_ATTEMPTS, backoffMs: BACKOFF_MS } }
  );
}