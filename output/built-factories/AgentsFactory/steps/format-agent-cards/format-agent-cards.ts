export async function executeFormatAgentCards(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const raw = input ? input["agent-sessions"] : undefined;
  if (!Array.isArray(raw)) {
    return fail("NO_AUTHORIZED_SESSIONS", "No authorized sessions were supplied in agent-sessions");
  }
  const allowed = new Set(["active", "idle", "paused", "blocked", "waiting", "queued", "pending", "running", "in-progress", "completed", "done", "finished", "failed", "error", "offline", "online", "busy", "stopped", "cancelled", "archived", "away"]);
  const authorized: Array<Record<string, unknown>> = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const rec = entry as Record<string, unknown>;
    if (rec["authorized"] === false) continue;
    const idValue = rec["id"] ?? rec["sessionId"] ?? rec["session_id"];
    if (typeof idValue !== "string" || idValue.trim().length === 0) continue;
    authorized.push(rec);
  }
  if (authorized.length === 0) {
    return fail("NO_AUTHORIZED_SESSIONS", "No authorized sessions were supplied in agent-sessions");
  }
  const cards: Array<Record<string, unknown>> = [];
  for (const rec of authorized) {
    const id = String((rec["id"] ?? rec["sessionId"] ?? rec["session_id"]) as string).trim();
    const statusRaw = rec["status"];
    let status = "idle";
    if (statusRaw !== undefined && statusRaw !== null && statusRaw !== "") {
      if (typeof statusRaw !== "string") {
        return fail("UNKNOWN_STATUS", `Unknown status for session ${id}`);
      }
      status = statusRaw.trim().toLowerCase();
      if (!allowed.has(status)) {
        return fail("UNKNOWN_STATUS", `Unknown status "${statusRaw}" for session ${id}`);
      }
    }
    const taskValue = rec["currentTask"] ?? rec["current_task"] ?? rec["task"] ?? rec["title"];
    const currentTask = typeof taskValue === "string" && taskValue.trim().length > 0 ? taskValue.trim().replace(/\s+/g, " ") : null;
    const modelValue = rec["model"] ?? rec["modelId"] ?? rec["model_id"];
    const model = typeof modelValue === "string" && modelValue.trim().length > 0 ? modelValue.trim() : null;
    const desktopDisplayName = currentTask ?? `Session ${id}`;
    let phoneDisplayName = currentTask ?? id;
    if (phoneDisplayName.length > 28) phoneDisplayName = phoneDisplayName.slice(0, 27).trimEnd() + "\u2026";
    const openChatTarget = `chat/${id}`;
    cards.push({
      id,
      sessionId: id,
      desktopDisplayName,
      phoneDisplayName,
      displayName: desktopDisplayName,
      title: desktopDisplayName,
      currentTask,
      model,
      status,
      openChatTarget,
      openChat: { label: "Open chat", target: openChatTarget, sessionId: id, id },
      desktop: { displayName: desktopDisplayName },
      phone: { displayName: phoneDisplayName },
    });
  }
  return { "agent-cards": cards };
}
