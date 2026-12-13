type Rec = Record<string, unknown>;

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRec(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function strField(rec: Rec, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = rec[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }
  const agentValue: unknown = rec["agent"];
  if (isRec(agentValue)) {
    const nestedId: unknown = agentValue["id"];
    if (typeof nestedId === "string" && nestedId.trim().length > 0) {
      return nestedId;
    }
  }
  return undefined;
}

function agentRefId(rec: Rec): string | undefined {
  return strField(rec, ["agentId", "agent_id", "agentID", "ownerId", "owner_id", "agent"]);
}

function mergeLists(primary: unknown[], extra: unknown[]): unknown[] {
  const out: unknown[] = [];
  const seen = new Set<string>();
  const push = (item: unknown): void => {
    let key: string;
    try {
      key = JSON.stringify(item) ?? String(item);
    } catch {
      key = String(item);
    }
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  };
  for (const item of primary) push(item);
  for (const item of extra) push(item);
  return out;
}

function groupByAgent(items: unknown[]): Map<string, unknown[]> {
  const groups = new Map<string, unknown[]>();
  for (const item of items) {
    if (!isRec(item)) continue;
    const agentId = agentRefId(item);
    if (agentId === undefined) continue;
    const existing = groups.get(agentId);
    if (existing === undefined) groups.set(agentId, [item]);
    else existing.push(item);
  }
  return groups;
}

export async function executeReadAgents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRec(input)) fail("MALFORMED_REQUEST", "input must be an object");
  if (!("snapshot" in input) || input["snapshot"] === undefined || input["snapshot"] === null) {
    fail("MALFORMED_REQUEST", "missing required input: snapshot");
  }
  let snapshot: unknown = input["snapshot"];
  if (typeof snapshot === "string") {
    if (snapshot.trim().length === 0) fail("MALFORMED_REQUEST", "snapshot must not be empty");
    try {
      snapshot = JSON.parse(snapshot) as unknown;
    } catch {
      fail("READ_FAILED", "snapshot string could not be read as JSON");
    }
  }
  let agentsRaw: unknown[] = [];
  let sessionsRaw: unknown[] = [];
  let tasksRaw: unknown[] = [];
  let messagesRaw: unknown[] = [];
  if (Array.isArray(snapshot)) {
    agentsRaw = snapshot;
  } else if (isRec(snapshot)) {
    const fieldNames = ["agents", "sessions", "tasks", "messages"];
    for (const field of fieldNames) {
      const value: unknown = snapshot[field];
      if (value !== undefined && !Array.isArray(value)) {
        fail("MALFORMED_REQUEST", "snapshot." + field + " must be an array when present");
      }
    }
    agentsRaw = asArray(snapshot["agents"]);
    sessionsRaw = asArray(snapshot["sessions"]);
    tasksRaw = asArray(snapshot["tasks"]);
    messagesRaw = asArray(snapshot["messages"]);
  } else {
    fail("MALFORMED_REQUEST", "snapshot must be an object or an array");
  }
  const sessionToAgent = new Map<string, string>();
  const registerSession = (item: unknown): void => {
    if (!isRec(item)) return;
    const sessionId = strField(item, ["id", "sessionId", "session_id"]);
    const owner = agentRefId(item);
    if (sessionId !== undefined && owner !== undefined) sessionToAgent.set(sessionId, owner);
  };
  for (const item of sessionsRaw) registerSession(item);
  for (const item of agentsRaw) {
    if (isRec(item)) {
      for (const nested of asArray(item["sessions"])) {
        registerSession(nested);
        if (isRec(nested) && sessionToAgent.get(strField(nested, ["id"]) ?? "") === undefined) {
          const nestedId = strField(nested, ["id"]);
          const agentId = strField(item, ["id", "agentId", "agent_id"]);
          if (nestedId !== undefined && agentId !== undefined) sessionToAgent.set(nestedId, agentId);
        }
      }
    }
  }
  const sessionsByAgent = groupByAgent(sessionsRaw);
  const tasksByAgent = groupByAgent(tasksRaw);
  const messagesByAgent = groupByAgent(messagesRaw);
  for (const item of messagesRaw) {
    if (!isRec(item)) continue;
    if (agentRefId(item) !== undefined) continue;
    const sessionId = strField(item, ["sessionId", "session_id", "session"]);
    if (sessionId === undefined) continue;
    const owner = sessionToAgent.get(sessionId);
    if (owner === undefined) continue;
    const existing = messagesByAgent.get(owner);
    if (existing === undefined) messagesByAgent.set(owner, [item]);
    else existing.push(item);
  }
  if (agentsRaw.length === 0) {
    const derivedIds: string[] = [];
    const seenIds = new Set<string>();
    const collect = (groups: Map<string, unknown[]>): void => {
      for (const key of groups.keys()) {
        if (!seenIds.has(key)) { seenIds.add(key); derivedIds.push(key); }
      }
    };
    collect(sessionsByAgent); collect(tasksByAgent); collect(messagesByAgent);
    if (derivedIds.length === 0) fail("READ_FAILED", "snapshot contains no agent rows to read");
    agentsRaw = derivedIds.map((id) => ({ id }));
  }
  const agents: Rec[] = [];
  let index = 0;
  for (const raw of agentsRaw) {
    let row: Rec;
    if (typeof raw === "string" && raw.trim().length > 0) {
      row = { id: raw };
    } else if (isRec(raw)) {
      row = raw;
    } else {
      fail("READ_FAILED", "agent row at index " + String(index) + " is not an object");
    }
    const id: string = strField(row, ["id", "agentId", "agent_id", "name"]) ?? "agent-" + String(index + 1);
    const state: string = strField(row, ["state", "status", "phase", "lifecycleState"]) ?? "unknown";
    const nestedSessions: unknown[] = asArray(row["sessions"]);
    const nestedTasks: unknown[] = asArray(row["tasks"]);
    const nestedMessages: unknown[] = asArray(row["messages"]);
    const sessions: unknown[] = mergeLists(nestedSessions, sessionsByAgent.get(id) ?? []);
    const tasks: unknown[] = mergeLists(nestedTasks, tasksByAgent.get(id) ?? []);
    const messages: unknown[] = mergeLists(nestedMessages, messagesByAgent.get(id) ?? []);
    const out: Rec = { ...row, id, state, sessions, tasks, messages };
    if (typeof row["status"] !== "string") out["status"] = state;
    agents.push(out);
    index += 1;
  }
  return { agents };
}
