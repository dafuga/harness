export async function executeRecordOutcome(input: Record<string, unknown>, deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const req: any = ((input as any)?.["validated-request"] ?? {}) as any;
  const published: any = ((input as any)?.["published-pull"] ?? {}) as any;
  const landing: any = ((input as any)?.landing ?? {}) as any;
  const status = landing?.status ?? null;
  const landed = status === "merged";
  const pull = published?.url ?? null;
  const history: any[] = Array.isArray(req?.history) ? req.history : [];
  const keptHistory = history.filter((h: any) => h && h.kept === true);
  const before = keptHistory.length ? keptHistory[0].average : 0;
  const after = keptHistory.length ? keptHistory[keptHistory.length - 1].average : 0;
  const cases: any[] = Array.isArray(req?.best?.cases) ? req.best.cases : [];
  const total = cases.length;
  const passing = cases.filter((c: any) => c && c.passed === true && c.error === null && c.dataDiffers === false).length;
  let kept = 0;
  let undone = 0;
  for (const h of history) {
    if (h && typeof h.round === "number" && h.round >= 1) {
      if (h.kept === true) kept++;
      else if (h.kept === false) undone++;
    }
  }
  const maxUsd = typeof req?.maxUsd === "number" ? req.maxUsd : 0;
  const remainingUsd = typeof req?.remainingUsd === "number" ? req.remainingUsd : 0;
  const spentUsd = Math.round((maxUsd - remainingUsd) * 10000) / 10000;
  const maxMinutes = typeof req?.maxMinutes === "number" ? req.maxMinutes : 0;
  const remainingMs = typeof req?.remainingMs === "number" ? req.remainingMs : 0;
  const used = maxMinutes - remainingMs / 60000;
  const reason = req?.reason ? String(req.reason) : "no reason given";
  const page = req?.page ?? "";
  const note = [
    `${page}: ${before}% to ${after}% on average, ${passing} of ${total} cases at target`,
    `Rounds: ${kept} kept, ${undone} undone`,
    `Used: $${spentUsd.toFixed(2)} of $${maxUsd} subscription allowance, ${used.toFixed(1)} of ${maxMinutes} minutes`,
    `Stopped: ${reason}`,
    `Pull request: ${pull ? pull : "none"}`,
    `Landing: ${status}, ${landing?.note ?? ""}`,
  ].join("\n");
  let noteRecorded = false;
  try {
    await deps.tracker("note", { item: req?.item, body: note });
    noteRecorded = true;
  } catch {
    noteRecorded = false;
  }
  return { outcome: { landed, status, pull, before, after, passing, total, kept, undone, spentUsd, note, noteRecorded } };
}
