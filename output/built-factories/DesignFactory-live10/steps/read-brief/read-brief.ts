const BUDGET_CAP = 50;
const NAME_RE = /^[a-z][a-z0-9-]{1,38}[a-z0-9]$/;

function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}

function pickText(reply: Record<string, unknown> | undefined): string {
  if (!reply || typeof reply !== "object") return "";
  const sources: Array<Record<string, unknown>> = [reply];
  for (const k of ["item", "result", "data"]) {
    const n = (reply as Record<string, unknown>)[k];
    if (n && typeof n === "object") sources.push(n as Record<string, unknown>);
  }
  for (const src of sources) {
    for (const k of ["content", "text", "brief", "body", "description", "goal"]) {
      const v = src[k];
      if (typeof v === "string" && v.trim() !== "") return v;
    }
  }
  return "";
}

function parseBudget(raw: unknown): { amount: number; paid: boolean } {
  let amount: number = NaN;
  let paid = false;
  if (typeof raw === "number") amount = raw;
  else if (typeof raw === "string" && raw.trim() !== "") amount = Number(raw.trim().replace(/^\$/, ""));
  else if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    const a = o.amount ?? o.usd ?? o.max;
    if (typeof a === "number") amount = a;
    else if (typeof a === "string" && a.trim() !== "") amount = Number(a.trim());
    paid = o.paid === true;
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > BUDGET_CAP) {
    fail("E_BUDGET_CAP", "budget must be a number above 0 and at most " + BUDGET_CAP);
  }
  return { amount, paid };
}

function toLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "");
}

function itemId(raw: unknown): string {
  if (typeof raw === "string" && raw.trim() !== "") return raw.trim();
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  if (raw && typeof raw === "object") {
    const id = (raw as Record<string, unknown>).id;
    if (typeof id === "string" && id.trim() !== "") return id.trim();
    if (typeof id === "number") return String(id);
  }
  return "";
}

function sizeOk(lines: string[]): boolean {
  return lines.length >= 5 && lines.length <= 15;
}

export async function executeReadBrief(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const name = input.name;
  if (typeof name !== "string" || !NAME_RE.test(name) || name.includes("--")) {
    fail("E_NAME_INVALID", "factory name must be lowercase letters, digits and single hyphens (3-40 chars)");
  }

  const trackerId = itemId(input.trackerItem);
  if (!trackerId) fail("E_NO_TRACKER_ITEM", "a tracker item is required");

  const budget = parseBudget(input.budget);
  const mock = input.mock === true || input.mock === "true";
  if (mock && (budget.paid || input.paid === true)) {
    fail("E_PAID_CALL_IN_MOCK", "paid calls are refused in mock mode");
  }

  const goal = typeof input.goal === "string" ? input.goal : "";
  const spec = typeof input.spec === "string" ? input.spec.trim() : "";
  const from = itemId(input.from);
  if (goal.trim() === "" && !spec && !from) {
    fail("E_BRIEF_SIZE", "a brief is required via goal, spec or from (5-15 lines)");
  }

  const trackerReply = (await deps.tracker("read-item", { item: trackerId })) || {};
  if (trackerReply.found === false || trackerReply.exists === false) {
    fail("E_NO_TRACKER_ITEM", "tracker item not found: " + trackerId);
  }

  let lines: string[] = [];
  let source = "";
  const goalLines = toLines(goal);

  if (spec) {
    const fileReply = (await deps.fs("read-brief", { path: spec })) || {};
    lines = toLines(pickText(fileReply));
    source = "spec";
    if (!sizeOk(lines) && sizeOk(goalLines)) {
      lines = goalLines;
      source = "goal";
    }
  } else if (goal.trim() !== "") {
    lines = goalLines;
    source = "goal";
  } else {
    if (from === trackerId) {
      lines = toLines(pickText(trackerReply));
    } else {
      const fromReply = (await deps.tracker("read-item", { item: from })) || {};
      if (fromReply.found === false || fromReply.exists === false) {
        fail("E_NO_TRACKER_ITEM", "tracker item not found: " + from);
      }
      lines = toLines(pickText(fromReply));
    }
    source = "from";
  }

  if (!sizeOk(lines)) {
    fail("E_BRIEF_SIZE", "brief must be 5-15 lines, got " + lines.length);
  }

  return {
    "checked-brief": {
      name,
      brief: lines.join("\n"),
      lines,
      lineCount: lines.length,
      source,
      trackerItem: trackerId,
      budget: budget.amount,
      mock,
    },
  };
}
