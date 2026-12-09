type Deps = {
  fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

const BUDGET_CAP = 50;
const MIN_LINES = 5;
const MAX_LINES = 15;

function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function present(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  return true;
}

function pickText(reply: unknown): string {
  if (typeof reply === "string") return reply;
  if (!reply || typeof reply !== "object") return "";
  const r = reply as Record<string, unknown>;
  for (const k of ["content", "text", "brief", "body", "description"]) {
    const v = r[k];
    if (typeof v === "string" && v.trim().length > 0) return v;
    if (Array.isArray(v) && v.every((x) => typeof x === "string") && v.length > 0) return v.join("\n");
  }
  const item = r["item"];
  if (item && typeof item === "object") return pickText(item);
  return "";
}

function isPaid(reply: unknown): boolean {
  if (!reply || typeof reply !== "object") return false;
  const r = reply as Record<string, unknown>;
  if (r["paid"] === true || r["billable"] === true) return true;
  return typeof r["cost"] === "number" && (r["cost"] as number) > 0;
}

export async function executeReadBrief(
  input: Record<string, unknown>,
  deps: Deps
): Promise<Record<string, unknown>> {
  const inp = input || {};

  // factory name
  const name = inp["name"];
  if (typeof name !== "string" || !/^[a-z][a-z0-9-]{1,39}$/.test(name) || name.endsWith("-") || name.includes("--")) {
    fail("E_NAME_INVALID", "factory name must be 2-40 chars of lowercase letters, digits and single dashes, starting with a letter");
  }

  // tracker item is mandatory
  const trackerItem = inp["trackerItem"];
  if (!present(trackerItem)) {
    fail("E_NO_TRACKER_ITEM", "refusing to read a brief without a tracker item");
  }

  // budget
  let budget: number = NaN;
  const rawBudget = inp["budget"];
  if (typeof rawBudget === "number") budget = rawBudget;
  else if (typeof rawBudget === "string" && /^\s*\d+(\.\d+)?\s*$/.test(rawBudget)) budget = Number(rawBudget);
  if (!Number.isFinite(budget) || budget <= 0 || budget > BUDGET_CAP) {
    fail("E_BUDGET_CAP", "budget must be a positive number of at most " + BUDGET_CAP);
  }

  const mock = inp["mock"] === true || inp["mock"] === "true";

  // brief source
  const goal = inp["goal"];
  const spec = inp["spec"];
  const from = inp["from"];
  let source = "";
  if (typeof goal === "string" && goal.trim().length > 0) source = "goal";
  else if (typeof spec === "string" && spec.trim().length > 0) source = "spec";
  else if (typeof from === "string" && from.trim().length > 0) source = "from";
  else fail("E_BRIEF_SIZE", "a brief is required: give goal, spec or from");

  // outside actions
  const briefReply = await deps.fs("read-brief", { source, goal, spec, from, mock });
  if (mock && isPaid(briefReply)) fail("E_PAID_CALL_IN_MOCK", "paid call refused in mock mode");

  const itemReply = await deps.tracker("read-item", { item: trackerItem, trackerItem, mock });
  if (mock && isPaid(itemReply)) fail("E_PAID_CALL_IN_MOCK", "paid call refused in mock mode");
  if (
    itemReply &&
    typeof itemReply === "object" &&
    ((itemReply as Record<string, unknown>)["found"] === false || (itemReply as Record<string, unknown>)["exists"] === false)
  ) {
    fail("E_NO_TRACKER_ITEM", "tracker item not found");
  }

  let text = "";
  if (source === "goal") {
    text = goal as string;
  } else if (source === "spec") {
    text = pickText(briefReply);
    if (!text && (spec as string).includes("\n")) text = spec as string;
  } else {
    text = pickText(itemReply);
    if (!text && (from as string).includes("\n")) text = from as string;
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < MIN_LINES || lines.length > MAX_LINES) {
    fail("E_BRIEF_SIZE", "brief must be " + MIN_LINES + "-" + MAX_LINES + " lines, got " + lines.length);
  }

  return {
    "checked-brief": {
      name,
      brief: lines.join("\n"),
      lines: lines.length,
      source,
      trackerItem,
      budget,
      mock,
    },
  };
}
