export async function executeDeriveStatusChips(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw fail("EMPTY_OVERVIEW", "overview-counts is required");
  }
  const connectionValue = input["connection"];
  const statusValue = input["status"];
  if (
    input["offline"] === true ||
    input["online"] === false ||
    connectionValue === "offline" ||
    statusValue === "offline"
  ) {
    throw fail("OFFLINE", "connection is offline");
  }
  const overview = input["overview-counts"];
  if (!overview || typeof overview !== "object" || Array.isArray(overview)) {
    throw fail("EMPTY_OVERVIEW", "overview-counts is required");
  }
  const record = overview as Record<string, unknown>;
  const keys = Object.keys(record).filter(
    (key) => record[key] !== undefined && record[key] !== null
  );
  if (keys.length === 0) {
    throw fail("EMPTY_OVERVIEW", "overview-counts is empty");
  }
  const num = (value: unknown): number =>
    typeof value === "number" && Number.isFinite(value) ? value : 0;
  const needsYou = num(record["needsYou"]);
  const activeTasks = num(record["activeTasks"]);
  const reminders = num(record["reminders"]);
  const projects = num(record["projects"]);
  const agents = num(record["agents"]);
  const chips: Array<Record<string, unknown>> = [
    { id: "connection", label: "Connected", tone: "quiet", state: "connected" },
    {
      id: "sync",
      label: activeTasks > 0 ? "Syncing" : "Up to date",
      tone: "quiet",
      state: activeTasks > 0 ? "syncing" : "up-to-date",
      count: activeTasks,
    },
    { id: "quota", label: "Quota available", tone: "quiet", state: "within-quota" },
  ];
  if (needsYou > 0) {
    chips.push({
      id: "needs-you",
      label: needsYou === 1 ? "1 needs you" : `${needsYou} need you`,
      tone: "attention",
      state: "action-needed",
      count: needsYou,
    });
  }
  if (reminders > 0) {
    chips.push({
      id: "reminders",
      label: reminders === 1 ? "1 reminder" : `${reminders} reminders`,
      tone: "quiet",
      state: "pending",
      count: reminders,
    });
  }
  if (activeTasks > 0) {
    chips.push({
      id: "active-tasks",
      label: activeTasks === 1 ? "1 active task" : `${activeTasks} active tasks`,
      tone: "quiet",
      state: "active",
      count: activeTasks,
    });
  }
  if (projects > 0 || agents > 0) {
    chips.push({
      id: "overview",
      label: `${projects} projects · ${agents} agents`,
      tone: "quiet",
      state: "summarized",
      projects,
      agents,
    });
  }
  return { "status-chips": chips };
}
