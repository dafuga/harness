const BUDGET_CAP = 100;
const MIN_LINES = 5;
const MAX_LINES = 15;

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function nonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

function toLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

export async function executeReadBrief(
  input: Record<string, unknown>,
  deps: {
    fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  const inp = input ?? {};

  // factory name
  const name = inp.name;
  if (typeof name !== "string" || !/^[a-z][a-z0-9-]{1,47}$/.test(name) || name.endsWith("-")) {
    throw fail("E_NAME_INVALID", "Factory name must be lowercase letters, digits and dashes (2-48 chars).");
  }

  // tracker item is mandatory
  const trackerItem = inp.trackerItem;
  if (!nonEmptyString(trackerItem)) {
    throw fail("E_NO_TRACKER_ITEM", "Refusing to run without a tracker item.");
  }

  // budget
  let budget: number;
  const rawBudget = inp.budget;
  if (typeof rawBudget === "number") {
    budget = rawBudget;
  } else if (typeof rawBudget === "string" && rawBudget.trim() !== "") {
    budget = Number(rawBudget);
  } else {
    budget = NaN;
  }
  if (!Number.isFinite(budget) || budget < 0 || budget > BUDGET_CAP) {
    throw fail("E_BUDGET_CAP", "Budget must be a number between 0 and " + BUDGET_CAP + ".");
  }

  // mock mode: a positive budget means paid calls would be allowed
  const mock = inp.mock === true || inp.mock === "true";
  if (mock && budget > 0) {
    throw fail("E_PAID_CALL_IN_MOCK", "Paid calls are refused in mock mode.");
  }

  // verify the tracker item exists
  const itemReply = await deps.tracker("read-item", { item: trackerItem });
  const itemContent = itemReply ? itemReply.content : undefined;
  if (!nonEmptyString(itemContent)) {
    throw fail("E_NO_TRACKER_ITEM", "Tracker item is missing or empty.");
  }

  // read the brief
  let briefText: string;
  let source: string;
  if (nonEmptyString(inp.goal)) {
    briefText = inp.goal;
    source = "goal";
  } else if (nonEmptyString(inp.spec)) {
    const r = await deps.fs("read-brief", { path: inp.spec });
    const c = r ? r.content : undefined;
    if (typeof c !== "string") {
      throw fail("E_BRIEF_SIZE", "Spec file returned no content.");
    }
    briefText = c;
    source = "spec";
  } else if (nonEmptyString(inp.from)) {
    if (inp.from === trackerItem) {
      briefText = itemContent;
    } else {
      const r = await deps.tracker("read-item", { item: inp.from });
      const c = r ? r.content : undefined;
      if (typeof c !== "string") {
        throw fail("E_BRIEF_SIZE", "Tracker item returned no content.");
      }
      briefText = c;
    }
    source = "from";
  } else {
    throw fail("E_BRIEF_SIZE", "A brief is required via goal, spec or from.");
  }

  const lines = toLines(briefText);
  if (lines.length < MIN_LINES || lines.length > MAX_LINES) {
    throw fail(
      "E_BRIEF_SIZE",
      "Brief must be " + MIN_LINES + "-" + MAX_LINES + " lines, got " + lines.length + "."
    );
  }

  return {
    "checked-brief": {
      name,
      trackerItem,
      budget,
      mock,
      source,
      lineCount: lines.length,
      lines,
      text: lines.join("\n"),
    },
  };
}
