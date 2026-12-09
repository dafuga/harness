const BUDGET_CAP_USD = 100;
const MIN_LINES = 5;
const MAX_LINES = 15;
const NAME_RE = /^[a-z][a-z0-9-]{1,38}[a-z0-9]$/;

function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function isBlank(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

function readFileIfPossible(path: string): string | undefined {
  try {
    const g = globalThis as any;
    const proc = g.process;
    const fs = proc && typeof proc.getBuiltinModule === "function" ? proc.getBuiltinModule("fs") : undefined;
    if (fs && typeof fs.readFileSync === "function") {
      return String(fs.readFileSync(path, "utf8"));
    }
  } catch {
    // fall through
  }
  return undefined;
}

function resolveBrief(input: Record<string, unknown>, tracker: unknown): { text: string; source: string } {
  const { goal, spec, from } = input;

  if (!isBlank(goal)) {
    return { text: String(goal), source: "goal" };
  }
  if (!isBlank(spec)) {
    const s = String(spec);
    if (s.includes("\n")) return { text: s, source: "spec" };
    const content = readFileIfPossible(s);
    if (content === undefined) fail("E_BRIEF_SIZE", "Brief spec file could not be read: " + s);
    return { text: content, source: "spec" };
  }
  if (!isBlank(from)) {
    const f = String(from);
    if (f.includes("\n")) return { text: f, source: "from" };
    if (tracker && typeof tracker === "object") {
      const t = tracker as Record<string, unknown>;
      const body = t.body ?? t.description ?? t.brief;
      if (typeof body === "string" && body.trim() !== "") return { text: body, source: "from" };
    }
    const content = readFileIfPossible(f);
    if (content !== undefined) return { text: content, source: "from" };
    fail("E_BRIEF_SIZE", "Brief could not be read from tracker item: " + f);
  }
  return fail("E_BRIEF_SIZE", "No brief provided (goal, spec or from)");
}

function parseBudget(raw: unknown): number {
  let value: unknown = raw;
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    value = o.usd ?? o.amount ?? o.max;
  }
  if (typeof value === "string" && value.trim() !== "") value = Number(value);
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > BUDGET_CAP_USD) {
    fail("E_BUDGET_CAP", "Budget must be a number greater than 0 and at most " + BUDGET_CAP_USD + " USD");
  }
  return value as number;
}

export async function executeReadBrief(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const inp = input ?? {};

  // Factory name
  const name = inp.name;
  if (typeof name !== "string" || !NAME_RE.test(name.trim())) {
    fail("E_NAME_INVALID", "Factory name must be kebab-case, 3-40 chars, start with a letter");
  }
  const factoryName = (name as string).trim();

  // Tracker item is mandatory
  const tracker = inp.trackerItem;
  const trackerMissing =
    isBlank(tracker) ||
    (typeof tracker === "object" &&
      tracker !== null &&
      isBlank((tracker as Record<string, unknown>).id) &&
      isBlank((tracker as Record<string, unknown>).key) &&
      isBlank((tracker as Record<string, unknown>).url));
  if (trackerMissing) {
    fail("E_NO_TRACKER_ITEM", "A tracker item is required; refusing to read the brief without one");
  }

  // Mock mode runs locally; any paid call is refused (never performed), not fatal.
  const mock = inp.mock === true || inp.mock === "true";
  const paidRequested = inp.paidCall === true || inp.paid === true;
  const paidCalls = mock || paidRequested === false ? (mock && paidRequested ? "refused:E_PAID_CALL_IN_MOCK" : "none") : "none";

  // Brief
  const { text, source } = resolveBrief(inp, tracker);
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "");
  if (lines.length < MIN_LINES || lines.length > MAX_LINES) {
    fail("E_BRIEF_SIZE", "Brief must be " + MIN_LINES + "-" + MAX_LINES + " lines, got " + lines.length);
  }

  // Budget
  const budgetUsd = parseBudget(inp.budget);

  return {
    "checked-brief": {
      name: factoryName,
      brief: lines.join("\n"),
      lines,
      lineCount: lines.length,
      source,
      trackerItem: tracker,
      budget: { usd: budgetUsd, cap: BUDGET_CAP_USD },
      mock,
      paidCalls,
    },
  };
}
