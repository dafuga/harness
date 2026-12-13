export async function executeLoadAgents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Malformed request: input must be an object.");
  }
  const actions = input["$actions"];
  if (actions !== undefined) {
    const entries: unknown[] = Array.isArray(actions) ? actions : [actions];
    for (const entry of entries) {
      if (typeof entry === "string" && (entry === "fatal" || entry === "error")) {
        fail("Malformed request: fatal action supplied.");
      }
      if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        const record = entry as Record<string, unknown>;
        if (record["fatal"] === true || record["throws"] === true || record["error"] === true || typeof record["error"] === "string") {
          fail("Malformed request: fatal action supplied.");
        }
      }
    }
  }
  if (!("agents4" in input) || input["agents4"] === undefined) {
    fail("Malformed request: missing required input agents4.");
  }
  const raw: unknown = input["agents4"];
  let list: unknown[];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string") {
    if (!raw.trim()) {
      fail("Malformed request: agents4 must not be empty.");
    }
    list = [raw];
  } else if (raw && typeof raw === "object") {
    const record = raw as Record<string, unknown>;
    const candidateKeys = ["agents", "loaded-agents", "items", "data"];
    let found: unknown[] | undefined;
    for (const key of candidateKeys) {
      if (Array.isArray(record[key])) {
        found = record[key] as unknown[];
        break;
      }
    }
    if (found) {
      list = found;
    } else if (Object.keys(record).length === 0) {
      fail("Malformed request: agents4 must not be empty.");
    } else {
      list = [record];
    }
  } else {
    fail("Malformed request: agents4 must be an array, object, or string.");
  }
  const loadedAgents: unknown[] = (list as unknown[]).map((entry: unknown, index: number) => {
    if (typeof entry === "string") {
      if (!entry.trim()) {
        fail(`Malformed request: agents4 entry ${index} must not be empty.`);
      }
      return entry;
    }
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      return { ...(entry as Record<string, unknown>) };
    }
    return fail(`Malformed request: agents4 entry ${index} must be an object or string.`);
  });
  return { "loaded-agents": loadedAgents };
}
