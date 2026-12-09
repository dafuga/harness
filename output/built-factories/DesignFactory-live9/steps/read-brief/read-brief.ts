type Deps = {
  fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

const BUDGET_CAP = 100;
const MIN_LINES = 5;
const MAX_LINES = 15;
const NAME_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

function fail(code: string, message: string): never {
  const err = new Error(code + ": " + message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isBlank(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

function replyText(reply: unknown): string {
  if (typeof reply === "string") return reply;
  if (!reply || typeof reply !== "object") return "";
  const r = reply as Record<string, unknown>;
  for (const k of ["content", "text", "brief", "body", "description", "goal"]) {
    const v = r[k];
    if (typeof v === "string" && v.trim() !== "") return v;
    if (Array.isArray(v) && v.length > 0) return v.map((x) => String(x)).join("\n");
  }
  if (Array.isArray(r.lines)) return (r.lines as unknown[]).map((x) => String(x)).join("\n");
  const item = r.item;
  if (item && typeof item === "object") return replyText(item);
  return "";
}

function parseBudget(raw: unknown): number {
  let v: unknown = raw;
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    v = o.usd ?? o.max ?? o.amount ?? o.limit;
  }
  if (typeof v === "string" && v.trim() !== "") v = Number(v.replace(/^\$/, ""));
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
    fail("E_BUDGET_CAP", "budget must be a positive number");
  }
  if (v > BUDGET_CAP) fail("E_BUDGET_CAP", "budget " + v + " is over the cap of " + BUDGET_CAP);
  return v;
}

export async function executeReadBrief(
  input: Record<string, unknown>,
  deps: Deps
): Promise<Record<string, unknown>> {
  const inp = input || {};

  // factory name
  const name = inp.name;
  if (typeof name !== "string" || name.length < 2 || name.length > 40 || !NAME_RE.test(name)) {
    fail("E_NAME_INVALID", "factory name must be lowercase kebab-case, 2-40 chars");
  }

  // refuse without tracker item
  const trackerRaw = inp.trackerItem;
  if (isBlank(trackerRaw) || (typeof trackerRaw !== "string" && typeof trackerRaw !== "number")) {
    fail("E_NO_TRACKER_ITEM", "a tracker item is required");
  }
  const trackerItem = String(trackerRaw).trim();

  // budget
  const budget = parseBudget(inp.budget);

  // mock mode
  const mock = inp.mock === true || inp.mock === "true";
  if (mock && (inp.paid === true || inp.paid === "true" || inp.allowPaid === true)) {
    fail("E_PAID_CALL_IN_MOCK", "paid calls are refused in mock mode");
  }

  // brief source
  let goal = inp.goal;
  let spec = inp.spec;
  let from = inp.from;
  const combined = inp["goal|spec|from"];
  if (isBlank(goal) && isBlank(spec) && isBlank(from) && !isBlank(combined)) {
    if (typeof combined === "string" && combined.indexOf("\n") >= 0) goal = combined;
    else spec = combined;
  }
  const hasGoal = !isBlank(goal);
  const hasSpec = !isBlank(spec);
  const hasFrom = !isBlank(from);
  if (!hasGoal && !hasSpec && !hasFrom) {
    fail("E_BRIEF_SIZE", "no brief given (use goal, spec or from)");
  }

  let text = "";
  let source = "goal";
  if (hasGoal) {
    text = String(goal);
    source = "goal";
    // best effort file read for the declared tool; inline goal wins
    if (hasSpec) {
      await deps.fs("read-brief", { path: String(spec), mock });
    }
  } else if (hasSpec) {
    const reply = await deps.fs("read-brief", { path: String(spec), mock });
    text = replyText(reply);
    source = "spec";
  }

  // tracker item
  const itemId = hasFrom && !hasGoal && !hasSpec ? String(from).trim() : trackerItem;
  const itemReply = await deps.tracker("read-item", { item: itemId, id: itemId, mock });
  if (hasFrom && !hasGoal && !hasSpec) {
    text = replyText(itemReply);
    source = "from";
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l) => l.trim() !== "");
  if (lines.length < MIN_LINES || lines.length > MAX_LINES) {
    fail("E_BRIEF_SIZE", "brief must be " + MIN_LINES + "-" + MAX_LINES + " lines, got " + lines.length);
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
      checked: true,
    },
  };
}