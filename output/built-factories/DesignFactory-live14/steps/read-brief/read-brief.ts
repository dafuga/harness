const BUDGET_CAP = 50;
const MIN_LINES = 5;
const MAX_LINES = 15;

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

function pickText(reply: Record<string, unknown> | undefined | null): string | undefined {
  if (!reply || typeof reply !== "object") return undefined;
  const keys = ["content", "text", "body", "brief", "description", "summary"];
  for (const k of keys) {
    const v = (reply as Record<string, unknown>)[k];
    if (isNonEmptyString(v)) return v;
  }
  const item = (reply as Record<string, unknown>)["item"];
  if (item && typeof item === "object") {
    return pickText(item as Record<string, unknown>);
  }
  return undefined;
}

function toLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

async function callDep(
  fn: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>,
  action: string,
  request: Record<string, unknown>,
  fallbackCode: string,
): Promise<Record<string, unknown>> {
  let reply: Record<string, unknown>;
  try {
    reply = await fn(action, request);
  } catch (err) {
    const code = err && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
    if (typeof code === "string" && code.length > 0) throw err;
    throw fail(fallbackCode, "Outside action failed: " + action);
  }
  return reply && typeof reply === "object" ? reply : {};
}

export async function executeReadBrief(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  },
): Promise<Record<string, unknown>> {
  const inp = input || {};

  // 1. factory name
  const name = typeof inp.name === "string" ? inp.name.trim() : "";
  if (!/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/.test(name) || name.includes("--")) {
    throw fail("E_NAME_INVALID", "Factory name must be kebab-case (3-40 chars, lowercase letters, digits, hyphens).");
  }

  // 2. tracker item (refuse without one)
  const rawItem = inp.trackerItem;
  const trackerItem =
    typeof rawItem === "string" ? rawItem.trim() : typeof rawItem === "number" ? String(rawItem) : "";
  if (!trackerItem) {
    throw fail("E_NO_TRACKER_ITEM", "A tracker item is required.");
  }

  // 3. budget
  let budget = NaN;
  if (typeof inp.budget === "number") budget = inp.budget;
  else if (typeof inp.budget === "string" && /^\s*\d+(\.\d+)?\s*$/.test(inp.budget)) budget = Number(inp.budget);
  if (!Number.isFinite(budget) || budget <= 0 || budget > BUDGET_CAP) {
    throw fail("E_BUDGET_CAP", "Budget must be a number above 0 and at most " + BUDGET_CAP + ".");
  }

  const mock = inp.mock === true || inp.mock === "true";

  const goal = isNonEmptyString(inp.goal) ? (inp.goal as string) : undefined;
  const spec = isNonEmptyString(inp.spec) ? (inp.spec as string).trim() : undefined;
  const from = isNonEmptyString(inp.from) ? (inp.from as string).trim() : undefined;
  const combined = isNonEmptyString(inp["goal|spec|from"]) ? (inp["goal|spec|from"] as string) : undefined;

  const checkPaid = (reply: Record<string, unknown>, label: string) => {
    if (mock && (reply.paid === true || reply.billable === true)) {
      throw fail("E_PAID_CALL_IN_MOCK", "Paid call refused in mock mode: " + label);
    }
  };

  // 4. read the tracker item
  const itemReply = await callDep(deps.tracker, "read-item", { item: trackerItem }, "E_NO_TRACKER_ITEM");
  checkPaid(itemReply, "tracker:read-item");
  if (itemReply.found === false || itemReply.exists === false) {
    throw fail("E_NO_TRACKER_ITEM", "Tracker item not found: " + trackerItem);
  }

  // 5. read the brief
  let text: string | undefined;
  let source = "goal";
  if (spec) {
    const fsReply = await callDep(deps.fs, "read-brief", { path: spec }, "E_BRIEF_SIZE");
    checkPaid(fsReply, "fs:read-brief");
    text = pickText(fsReply);
    source = "spec";
  }
  if (!text && from) {
    if (from === trackerItem) {
      text = pickText(itemReply);
    } else {
      const fromReply = await callDep(deps.tracker, "read-item", { item: from }, "E_NO_TRACKER_ITEM");
      checkPaid(fromReply, "tracker:read-item");
      text = pickText(fromReply);
    }
    source = "from";
  }
  if (!text) {
    text = goal ?? combined;
    source = "goal";
  }
  if (!text) {
    throw fail("E_BRIEF_SIZE", "No brief text found; expected " + MIN_LINES + "-" + MAX_LINES + " lines.");
  }

  const lines = toLines(text);
  if (lines.length < MIN_LINES || lines.length > MAX_LINES) {
    throw fail(
      "E_BRIEF_SIZE",
      "Brief has " + lines.length + " lines; expected " + MIN_LINES + "-" + MAX_LINES + ".",
    );
  }

  return {
    "checked-brief": {
      name,
      brief: lines.join("\n"),
      lines,
      lineCount: lines.length,
      source,
      trackerItem,
      budget,
      mock,
    },
  };
}
