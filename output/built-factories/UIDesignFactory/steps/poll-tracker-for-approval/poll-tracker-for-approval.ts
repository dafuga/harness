// PollTrackerForApproval checks the tracker for a pinned Approve on the published commit.
type TerminalState = "awaiting-review" | "approved-handoff" | "existing-approved" | "budget-capped" | "failed";
type AllowedErrorCode = "INVALID_REQUEST" | "PAID_CALL_REFUSED_IN_MOCK" | "PREFLIGHT_FAILED" | "BUDGET_CAP_HIT" | "SELF_CHECK_NOT_CLEAN" | "PUBLISH_FAILED";
const POLL_INTERVAL_MS = 2000;
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isAllowedErrorCode(value: string): value is AllowedErrorCode {
  return value === "INVALID_REQUEST" || value === "PAID_CALL_REFUSED_IN_MOCK" || value === "PREFLIGHT_FAILED" || value === "BUDGET_CAP_HIT" || value === "SELF_CHECK_NOT_CLEAN" || value === "PUBLISH_FAILED";
}
function makeError(code: AllowedErrorCode, message: string): Error & { code: AllowedErrorCode; state: TerminalState } {
  const error = new Error(message) as Error & { code: AllowedErrorCode; state: TerminalState };
  error.code = code;
  error.state = code === "BUDGET_CAP_HIT" ? "budget-capped" : "failed";
  return error;
}
function fail(code: AllowedErrorCode, message: string): never {
  throw makeError(code, message);
}
function textField(value: unknown, keys: string[]): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (!isRecord(value)) return "";
  for (const key of keys) {
    const candidate = value[key];
    if (typeof candidate === "string" && candidate.trim() !== "") return candidate.trim();
    if (typeof candidate === "number" && Number.isFinite(candidate)) return String(candidate);
  }
  return "";
}
function numberField(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const candidate = record[key];
    if (typeof candidate === "number" && Number.isFinite(candidate)) return candidate;
  }
  return undefined;
}
function isPinnedApproval(content: string, publishedCommit: string): boolean {
  if (content.trim() === "" || publishedCommit === "") return false;
  const wanted = publishedCommit.toLowerCase();
  const lines = content.split("\n");
  // A pinned approval line names Approve and the published commit on the same line.
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (!lower.includes("approve")) continue;
    if (!lower.includes(wanted)) continue;
    if (lower.includes("not approve") || lower.includes("not approved") || lower.includes("no approval") || lower.includes("awaiting approval") || lower.includes("approval pending") || lower.includes("revoked") || lower.includes("withdrawn")) continue;
    return true;
  }
  return false;
}
export async function executePollTrackerForApproval(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; model: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; playwright: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail("INVALID_REQUEST", "Input object with published-commit, tracker-item and validated-request is missing.");
  const publishedCommit = textField(input["published-commit"], ["commit", "hash", "sha", "published-commit", "id"]);
  const trackerItem = textField(input["tracker-item"], ["item", "tracker-item", "id", "key"]);
  const validatedRaw = input["validated-request"];
  if (publishedCommit === "") fail("INVALID_REQUEST", "published-commit is missing.");
  if (trackerItem === "") fail("INVALID_REQUEST", "tracker-item is missing.");
  if (validatedRaw === undefined || validatedRaw === null || validatedRaw === false || (typeof validatedRaw === "string" && validatedRaw.trim() === "")) fail("INVALID_REQUEST", "validated-request is missing.");
  const validatedRequest: Record<string, unknown> = isRecord(validatedRaw) ? validatedRaw : {};
  if (validatedRequest["validated"] === false || validatedRequest["valid"] === false || validatedRequest["isValidated"] === false) fail("INVALID_REQUEST", "validated-request does not mark the request as validated.");
  if (validatedRequest["preflightOk"] === false || validatedRequest["preflight"] === "failed") fail("PREFLIGHT_FAILED", "Preflight check failed before polling.");
  if (validatedRequest["selfCheckClean"] === false || validatedRequest["selfCheck"] === "not-clean" || validatedRequest["selfCheck"] === "failed") fail("SELF_CHECK_NOT_CLEAN", "Self check is not clean.");
  if (validatedRequest["paidCallRequested"] === true || validatedRequest["paidCall"] === true) fail("PAID_CALL_REFUSED_IN_MOCK", "Paid model calls are refused in mock; this unit only polls the tracker.");
  const budgetRecord: Record<string, unknown> = isRecord(validatedRequest["budget"]) ? validatedRequest["budget"] : {};
  const spent = numberField(validatedRequest, ["budgetSpentUsd", "spentUsd", "budgetSpent", "spent"]) ?? numberField(budgetRecord, ["spentUsd", "spent", "usedUsd"]);
  const cap = numberField(validatedRequest, ["budgetCapUsd", "capUsd", "budgetCap", "cap"]) ?? numberField(budgetRecord, ["capUsd", "cap", "budgetCapUsd"]);
  if (validatedRequest["budgetCapHit"] === true || validatedRequest["budgetCapped"] === true || validatedRequest["budgetCapReached"] === true || (spent !== undefined && cap !== undefined && cap > 0 && spent >= cap)) fail("BUDGET_CAP_HIT", "Budget cap has been reached.");
  if (validatedRequest["publishFailed"] === true) fail("PUBLISH_FAILED", "Publish step failed before polling.");
  if (!deps || typeof deps.tracker !== "function") fail("PREFLIGHT_FAILED", "Tracker dependency is unavailable.");
  const requestedInterval = numberField(validatedRequest, ["pollIntervalMs", "intervalMs"]);
  const pollIntervalMs = requestedInterval !== undefined && requestedInterval > 0 ? requestedInterval : POLL_INTERVAL_MS;
  const requestedPolls = numberField(validatedRequest, ["maxPolls", "pollAttempts", "polls"]);
  const maxPolls = requestedPolls !== undefined ? Math.max(1, Math.min(3, Math.floor(requestedPolls))) : 1;
  let content = "";
  let polls = 0;
  let approved = false;
  // Poll at pollIntervalMs, 2000 ms by default; each invocation polls at most maxPolls times.
  try {
    for (let attempt = 0; attempt < maxPolls; attempt += 1) {
      polls += 1;
      const reply = await deps.tracker("read", { item: trackerItem });
      const replyContent = isRecord(reply) ? reply["content"] : undefined;
      content = typeof replyContent === "string" ? replyContent : "";
      approved = isPinnedApproval(content, publishedCommit);
      if (approved) break;
    }
  } catch (caught) {
    const candidate = typeof caught === "object" && caught !== null ? (caught as { code?: unknown }).code : undefined;
    if (typeof candidate === "string" && isAllowedErrorCode(candidate)) throw caught;
    throw makeError("PREFLIGHT_FAILED", "Tracker read failed while polling for approval.");
  }
  const lowerContent = content.toLowerCase();
  const existingApproved = validatedRequest["existingApproved"] === true || validatedRequest["alreadyApproved"] === true || lowerContent.includes("already approved") || lowerContent.includes("previously approved");
  const state: TerminalState = approved ? (existingApproved ? "existing-approved" : "approved-handoff") : "awaiting-review";
  return {
    "review-outcome": {
      state: state,
      approved: approved,
      pinnedApprove: approved,
      "published-commit": publishedCommit,
      "tracker-item": trackerItem,
      polls: polls,
      pollIntervalMs: pollIntervalMs,
      handoff: approved ? "plan-and-build" : null
    }
  };
}
