function codedError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

function normalizeStatus(raw: unknown): string {
  let value: unknown = raw;
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    value =
      obj.token ?? obj.status ?? obj.state ?? obj.type ?? obj.name ?? obj.label ?? obj.value;
  }
  if (typeof value !== "string") {
    throw codedError("UNKNOWN_STATUS", "Unknown agent status");
  }
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!normalized) {
    throw codedError("UNKNOWN_STATUS", "Unknown agent status");
  }
  return normalized;
}

const STATUS_TOKENS: Record<string, string> = {
  active: "running",
  running: "running",
  busy: "running",
  working: "running",
  in_progress: "running",
  executing: "running",
  processing: "running",
  online: "running",
  waiting: "waiting",
  waiting_input: "waiting",
  awaiting_input: "waiting",
  awaiting: "waiting",
  pending: "waiting",
  queued: "waiting",
  paused: "waiting",
  standby: "waiting",
  blocked: "blocked",
  error: "blocked",
  failed: "blocked",
  failure: "blocked",
  stuck: "blocked",
  denied: "blocked",
  rejected: "blocked",
  idle: "idle",
  inactive: "idle",
  offline: "idle",
  done: "idle",
  completed: "idle",
  complete: "idle",
  finished: "idle",
  stopped: "idle",
  ended: "idle",
};

function classifyStatus(raw: unknown): string {
  const normalized = normalizeStatus(raw);
  const token = STATUS_TOKENS[normalized];
  if (!token) {
    throw codedError("UNKNOWN_STATUS", `Unknown agent status: ${normalized}`);
  }
  return token;
}

export async function executeClassifyAgentStatus(
  input: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const cards = input?.["agent-cards"] ?? input?.agentCards;
  if (!Array.isArray(cards) || cards.length === 0) {
    throw codedError("NO_AUTHORIZED_SESSIONS", "No authorized sessions: agent-cards is missing or empty");
  }
  const classified = cards.map((card) => {
    if (card === null || typeof card !== "object" || Array.isArray(card)) {
      throw codedError("UNKNOWN_STATUS", "Unknown agent status: agent card is not an object");
    }
    const agent = card as Record<string, unknown>;
    const rawStatus = agent.status ?? agent.state ?? agent.classifiedStatus;
    const token = classifyStatus(rawStatus);
    return {
      ...agent,
      originalStatus: typeof agent.status === "string" ? agent.status : rawStatus,
      classifiedStatus: token,
      canonicalStatus: token,
      statusToken: token,
      state: token,
    };
  });
  return { "classified-agents": classified };
}
