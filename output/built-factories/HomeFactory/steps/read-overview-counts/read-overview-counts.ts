export async function executeReadOverviewCounts(input: Record<string, unknown>, deps: { hub: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const raw = input["live-overview-counts"];
  if (raw === undefined || raw === null) fail("EMPTY_OVERVIEW", "live-overview-counts is missing");
  if (typeof raw === "string" && raw.toLowerCase() === "offline") fail("OFFLINE", "live overview is offline");
  if (typeof raw !== "object") fail("EMPTY_OVERVIEW", "live-overview-counts is empty");
  const obj = raw as Record<string, unknown>;
  if (obj["offline"] === true || obj["status"] === "offline" || obj["online"] === false) fail("OFFLINE", "live overview is offline");
  const nested = obj["counts"] !== undefined ? obj["counts"] : obj["overview-counts"] !== undefined ? obj["overview-counts"] : obj["data"];
  const source = (nested !== undefined && nested !== null && typeof nested === "object" ? nested : obj) as Record<string, unknown>;
  const pick = (...keys: string[]): unknown => {
    for (const k of keys) if (source[k] !== undefined) return source[k];
    return undefined;
  };
  const num = (v: unknown): number => {
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    if (!Number.isFinite(n) || n < 0) fail("EMPTY_OVERVIEW", "live overview counts are invalid");
    return Math.trunc(n);
  };
  const needsRaw = pick("needsYou", "needs-you", "needs_you", "needs");
  const tasksRaw = pick("activeTasks", "active-tasks", "active_tasks", "tasks");
  const remindersRaw = pick("reminders", "reminder", "remindersCount");
  const projectsRaw = pick("projects", "project", "projectsCount");
  const agentsRaw = pick("agents", "agent", "agentsCount");
  if (needsRaw === undefined && tasksRaw === undefined && remindersRaw === undefined && projectsRaw === undefined && agentsRaw === undefined) fail("EMPTY_OVERVIEW", "live overview counts are empty");
  const counts = {
    needsYou: needsRaw === undefined ? 0 : num(needsRaw),
    activeTasks: tasksRaw === undefined ? 0 : num(tasksRaw),
    reminders: remindersRaw === undefined ? 0 : num(remindersRaw),
    projects: projectsRaw === undefined ? 0 : num(projectsRaw),
    agents: agentsRaw === undefined ? 0 : num(agentsRaw),
  };
  void deps;
  return { "overview-counts": counts };
}
