type Deps = {
  fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
};

const BUDGET_CAP = 500;
const MIN_LINES = 5;
const MAX_LINES = 15;

function fail(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function present(v: unknown): boolean {
  return typeof v === "string" ? v.trim().length > 0 : v !== undefined && v !== null && v !== "";
}

function isTrue(v: unknown): boolean {
  return v === true || v === "true" || v === 1 || v === "1";
}

export async function executeReadBrief(
  input: Record<string, unknown>,
  deps: Deps
): Promise<Record<string, unknown>> {
  const mock = isTrue(input.mock);

  // factory name
  const rawName = input.name;
  if (typeof rawName !== "string") {
    throw fail("E_NAME_INVALID", "factory name is missing or not a string");
  }
  const name = rawName.trim();
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name) || name.length < 3 || name.length > 40) {
    throw fail("E_NAME_INVALID", "factory name must be 3-40 chars of lowercase letters, digits and single hyphens");
  }

  // budget
  const rawBudget = input.budget;
  let budget = NaN;
  if (typeof rawBudget === "number") budget = rawBudget;
  else if (typeof rawBudget === "string" && rawBudget.trim() !== "") budget = Number(rawBudget);
  if (!Number.isFinite(budget) || budget <= 0 || budget > BUDGET_CAP) {
    throw fail("E_BUDGET_CAP", "budget must be a positive number not over " + BUDGET_CAP);
  }

  // tracker item is mandatory
  if (!present(input.trackerItem)) {
    throw fail("E_NO_TRACKER_ITEM", "refusing to run without a tracker item");
  }
  const trackerItem = String(input.trackerItem).trim();

  // mock mode never makes paid calls
  if (mock) {
    const paidFlags = ["paid", "paidCall", "paid_call", "provider", "model", "apiKey"];
    for (const k of paidFlags) {
      const v = input[k];
      if (v !== undefined && v !== null && v !== false && v !== "") {
        throw fail("E_PAID_CALL_IN_MOCK", "paid call requested in mock mode");
      }
    }
  }

  // verify the tracker item exists
  const itemReply = await deps.tracker("read-item", { item: trackerItem });
  const itemContent = itemReply && typeof itemReply.content === "string" ? itemReply.content : "";
  if (itemContent.trim().length === 0) {
    throw fail("E_NO_TRACKER_ITEM", "tracker item is empty or not found");
  }

  // read the brief
  let briefText = "";
  let source = "";
  if (present(input.goal)) {
    briefText = String(input.goal);
    source = "goal";
  } else if (present(input.spec)) {
    const reply = await deps.fs("read-brief", { path: String(input.spec).trim() });
    briefText = reply && typeof reply.content === "string" ? reply.content : "";
    source = "spec";
  } else if (present(input.from)) {
    const from = String(input.from).trim();
    if (from === trackerItem) {
      briefText = itemContent;
    } else {
      const reply = await deps.tracker("read-item", { item: from });
      briefText = reply && typeof reply.content === "string" ? reply.content : "";
    }
    source = "from";
  } else {
    throw fail("E_BRIEF_SIZE", "no brief given (goal, spec or from)");
  }

  const lines = briefText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < MIN_LINES || lines.length > MAX_LINES) {
    throw fail("E_BRIEF_SIZE", "brief must be " + MIN_LINES + "-" + MAX_LINES + " lines, got " + lines.length);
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