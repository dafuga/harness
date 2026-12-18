function fail(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
const completedStatuses = new Set(["done", "closed", "complete", "completed"]);
export async function executeFormatPlanSummaryCards(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw fail("EMPTY_PLANS", "plans-with-progress is missing");
  }
  const plans = input["plans-with-progress"];
  if (!Array.isArray(plans) || plans.length === 0) {
    throw fail("EMPTY_PLANS", "plans-with-progress is empty");
  }
  const cards = plans.map((raw: unknown, index: number) => {
    if (!isRecord(raw)) {
      throw fail("PLAN_UNAVAILABLE", "plan at index " + index + " is unavailable");
    }
    const id = typeof raw.id === "string" && raw.id.trim() ? raw.id : undefined;
    const title = typeof raw.title === "string" && raw.title.trim() ? raw.title : undefined;
    if (!id || !title) {
      throw fail("PLAN_UNAVAILABLE", "plan at index " + index + " is unavailable");
    }
    const ticketsRaw = Array.isArray(raw.tickets) ? raw.tickets : [];
    const tickets = ticketsRaw.filter(isRecord).map((t) => ({
      id: typeof t.id === "string" ? t.id : "",
      title: typeof t.title === "string" ? t.title : "",
      status: typeof t.status === "string" ? t.status : "todo",
    }));
    const progress = isRecord(raw.progress) ? raw.progress : {};
    const totalTickets = num(raw.totalTickets) ?? num(progress.totalTickets) ?? tickets.length;
    let completedTickets = num(raw.completedTickets) ?? num(progress.completedTickets);
    if (completedTickets === undefined) {
      completedTickets = tickets.filter((t) => completedStatuses.has(t.status)).length;
    }
    let pendingTickets = num(raw.pendingTickets) ?? num(progress.pendingTickets);
    if (pendingTickets === undefined) {
      pendingTickets = Math.max(0, totalTickets - completedTickets);
    }
    let progressPercent = num(raw.progressPercent) ?? num(progress.progressPercent);
    if (progressPercent === undefined) {
      progressPercent = totalTickets > 0 ? Math.round((completedTickets / totalTickets) * 100) : 0;
    }
    const openSteps = tickets.filter((t) => !completedStatuses.has(t.status));
    const path = typeof raw.path === "string" ? raw.path : null;
    const progressText = "done " + completedTickets + " of " + totalTickets;
    return {
      id,
      title,
      path,
      totalTickets,
      completedTickets,
      pendingTickets,
      progressPercent,
      progress: { totalTickets, completedTickets, pendingTickets, progressPercent },
      progressText,
      doneText: progressText,
      summaryText: title + " \u2014 " + progressText + " (" + progressPercent + "%)",
      openStepsCount: pendingTickets,
      openSteps,
      openStepsTargets: openSteps.map((t) => t.id).filter(Boolean),
      openStepsTarget: openSteps.length > 0 && openSteps[0].id ? openSteps[0].id : id,
      tickets,
    };
  });
  return { "plan-summary-cards": cards };
}
