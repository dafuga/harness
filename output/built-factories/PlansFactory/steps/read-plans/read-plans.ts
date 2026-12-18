export async function executeReadPlans(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    return error;
  };
  const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  const asCount = (v: unknown): number | undefined => {
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) return Math.floor(v);
    if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Math.max(0, Math.floor(Number(v)));
    return undefined;
  };
  const textOf = (rec: Record<string, unknown>, keys: string[]): string | undefined => {
    for (const k of keys) {
      const v = rec[k];
      if (typeof v === "string" && v.trim() !== "") return v;
    }
    return undefined;
  };
  const flatten = (items: unknown[]): Record<string, unknown>[] => {
    const out: Record<string, unknown>[] = [];
    for (const item of items) {
      if (isRecord(item)) {
        out.push(item);
        for (const k of ["tickets", "children", "issues", "subtasks", "steps", "items"]) {
          const child = item[k];
          if (Array.isArray(child)) out.push(...flatten(child));
        }
      } else if (Array.isArray(item)) {
        out.push(...flatten(item));
      } else if (typeof item === "string" && item.trim() !== "") {
        out.push({ id: item.trim(), title: item.trim() });
      }
    }
    return out;
  };
  const completedValues = new Set(["done", "complete", "completed", "closed", "resolved", "finished", "checked", "x", "closedtickets"]);
  const isCompleted = (t: Record<string, unknown>): boolean => {
    if (t.done === true || t.completed === true || t.isCompleted === true || t.checked === true || t.resolved === true) return true;
    const statusRaw = t.status ?? t.state ?? t.phase;
    if (typeof statusRaw === "string") {
      const normalized = statusRaw.toLowerCase().replace(/[^a-z]/g, "");
      if (completedValues.has(normalized)) return true;
    }
    if (typeof t.percent === "number" && t.percent >= 100) return true;
    if (typeof t.progressPercent === "number" && t.progressPercent >= 100) return true;
    return false;
  };
  const markdownCounts = (content: string): { total: number; completed: number } => {
    let total = 0;
    let completed = 0;
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^\s*[-*+]\s+\[( |x|X)\]/);
      if (match) {
        total += 1;
        if (match[1] === "x" || match[1] === "X") completed += 1;
      }
    }
    return { total, completed };
  };
  if (!input || typeof input !== "object") throw fail("EMPTY_PLANS", "authorized-plans is required");
  const raw = input["authorized-plans"];
  if (raw === undefined || raw === null || raw === "") throw fail("EMPTY_PLANS", "authorized-plans is required");
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string") {
    if (raw.trim() === "") throw fail("EMPTY_PLANS", "authorized-plans is empty");
    list = [raw];
  } else if (isRecord(raw)) {
    if (Array.isArray(raw.plans)) list = raw.plans as unknown[];
    else if (Array.isArray(raw["authorized-plans"])) list = raw["authorized-plans"] as unknown[];
    else if (Object.keys(raw).length === 0) throw fail("EMPTY_PLANS", "authorized-plans is empty");
    else if (typeof raw.id === "string" || typeof raw.title === "string" || typeof raw.name === "string" || typeof raw.path === "string" || typeof raw.content === "string" || typeof raw.document === "string" || Array.isArray(raw.tickets)) list = [raw];
    else list = Object.entries(raw).map(([key, value]) => isRecord(value) ? { id: key, ...value } : value);
  } else {
    throw fail("EMPTY_PLANS", "authorized-plans is missing or empty");
  }
  if (list.length === 0) throw fail("EMPTY_PLANS", "authorized-plans is empty");
  const ticketKeys = ["tickets", "children", "issues", "subtickets", "subtasks", "steps", "items", "nodes"];
  const contentKeys = ["content", "document", "body", "markdown", "text"];
  const plansWithProgress: Record<string, unknown>[] = [];
  for (const entry of list) {
    let plan: Record<string, unknown>;
    if (typeof entry === "string") {
      const trimmed = entry.trim();
      if (trimmed === "") throw fail("PLAN_UNAVAILABLE", "an authorized plan is unavailable");
      if (trimmed.includes("\n") || trimmed.includes("[ ]") || trimmed.includes("[x]")) {
        const heading = trimmed.split(/\r?\n/).find((line) => line.trim().startsWith("#"));
        plan = { title: heading ? heading.replace(/^#+\s*/, "").trim() : "Imported plan", content: entry };
      } else {
        plan = { id: trimmed, title: trimmed };
      }
    } else if (isRecord(entry)) {
      plan = entry;
    } else {
      throw fail("PLAN_UNAVAILABLE", "an authorized plan is unavailable");
    }
    if (plan.available === false || plan.unavailable === true) throw fail("PLAN_UNAVAILABLE", "an authorized plan is unavailable");
    if (typeof plan.status === "string" && plan.status.toLowerCase() === "unavailable") throw fail("PLAN_UNAVAILABLE", "an authorized plan is unavailable");
    if (plan.error) throw fail("PLAN_UNAVAILABLE", "an authorized plan is unavailable");
    const hasIdentity = (typeof plan.id === "string" && plan.id.trim() !== "") || typeof plan.id === "number" || (typeof plan.title === "string" && plan.title.trim() !== "") || (typeof plan.name === "string" && plan.name.trim() !== "") || typeof plan.path === "string";
    const content = textOf(plan, contentKeys);
    const hasTickets = ticketKeys.some((k) => Array.isArray(plan[k]));
    if (!hasIdentity && !content && !hasTickets) throw fail("PLAN_UNAVAILABLE", "an authorized plan is unavailable");
    let ticketSource: unknown[] = [];
    for (const k of ticketKeys) {
      if (Array.isArray(plan[k])) { ticketSource = plan[k] as unknown[]; break; }
    }
    const flatTickets = flatten(ticketSource);
    const md = content ? markdownCounts(content) : { total: 0, completed: 0 };
    const progressRec = isRecord(plan.progress) ? plan.progress : {};
    const explicitTotal = asCount(plan.totalTickets) ?? asCount(plan.total) ?? asCount(plan.totalCount) ?? asCount(plan.ticketCount) ?? asCount(progressRec.totalTickets) ?? asCount(progressRec.total);
    const explicitCompleted = asCount(plan.completedTickets) ?? asCount(plan.completedCount) ?? asCount(plan.doneCount) ?? asCount(progressRec.completedTickets) ?? asCount(progressRec.completed);
    let total = 0;
    let completed = 0;
    if (flatTickets.length > 0) {
      total = flatTickets.length;
      completed = flatTickets.filter((t) => isCompleted(t)).length;
    } else if (md.total > 0) {
      total = md.total;
      completed = md.completed;
    } else if (explicitTotal !== undefined) {
      total = explicitTotal;
      completed = explicitCompleted ?? 0;
    } else if (explicitCompleted !== undefined) {
      total = explicitCompleted;
      completed = explicitCompleted;
    }
    if (completed > total) completed = total;
    const pending = total - completed;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    plansWithProgress.push({
      ...plan,
      totalTickets: total,
      completedTickets: completed,
      pendingTickets: pending,
      progressPercent: percent,
      progress: { totalTickets: total, completedTickets: completed, pendingTickets: pending, percent, progressPercent: percent }
    });
  }
  if (plansWithProgress.length === 0) throw fail("EMPTY_PLANS", "authorized-plans is empty");
  return { "plans-with-progress": plansWithProgress };
}
