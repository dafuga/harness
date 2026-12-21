export async function executeSummarizeNotifications(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!Object.prototype.hasOwnProperty.call(input, "global alerts")) {
    throw Object.assign(new Error("Missing required input: global alerts"), { code: "MISSING_INPUT" });
  }
  if (!Object.prototype.hasOwnProperty.call(input, "offline sources")) {
    throw Object.assign(new Error("Missing required input: offline sources"), { code: "MISSING_INPUT" });
  }

  const alerts = input["global alerts"];
  const offlineSources = input["offline sources"];
  const priority = ["email", "calendar", "drive", "tasks", "messages"];

  const list = Array.isArray(alerts) ? alerts : [];
  const offline = new Set(Array.isArray(offlineSources) ? offlineSources.map(String) : []);
  const groups = new Map<string, unknown[]>();
  for (const source of priority) groups.set(source, []);
  for (const alert of list) {
    if (alert && typeof alert === "object") {
      const item = alert as Record<string, unknown>;
      const source = String(item.source ?? "");
      if (groups.has(source)) groups.get(source)!.push(alert);
    }
  }

  const lines: string[] = [];
  for (const source of priority) {
    const count = groups.get(source)!.length;
    if (count > 0) {
      const target = source === "email" ? "Inbox" : source === "calendar" ? "Calendar" : source === "drive" ? "Drive" : source === "tasks" ? "Tasks" : "Messages";
      lines.push(`${source}: ${count} alert${count === 1 ? "" : "s"} → ${target}`);
    } else if (offline.has(source)) {
      lines.push(`${source}: unavailable`);
    }
  }
  const unavailable = priority.filter(source => offline.has(source));
  if (unavailable.length) lines.push(`Unavailable: ${unavailable.join(", ")}`);

  return { summary: lines.join("\n") };
}