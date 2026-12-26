type Rec = Record<string, any>;
type TrackerDeps = { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> };
type Summary = { vr: Rec; landing: Rec; status: unknown; pull: unknown; before: number; after: number; passing: number; total: number; kept: number; undone: number };

function inputField(input: unknown, key: string): Rec {
  return ((input && typeof input === 'object' ? (input as Rec)[key] : undefined) ?? {}) as Rec;
}

function numberOr0(value: unknown): number {
  return typeof value === 'number' ? value : 0;
}

function averages(history: any[]): { before: number; after: number } {
  const keptEntries = history.filter((e: any) => e && e.kept === true);
  if (!keptEntries.length) return { before: 0, after: 0 };
  return { before: numberOr0(keptEntries[0].average), after: numberOr0(keptEntries[keptEntries.length - 1].average) };
}

function roundCounts(history: any[]): { kept: number; undone: number } {
  const rounds = history.filter((e: any) => e && typeof e.round === 'number' && e.round >= 1);
  const kept = rounds.filter((e: any) => e.kept === true).length;
  return { kept, undone: rounds.length - kept };
}

function passingCount(cases: any[]): number {
  return cases.filter((c: any) => c && c.passed === true && c.error === null && c.dataDiffers === false).length;
}

function spendLine(vr: Rec): { line: string; spentUsd: number } {
  const maxUsd = numberOr0(vr.maxUsd);
  const spentUsd = Math.round((maxUsd - numberOr0(vr.remainingUsd)) * 10000) / 10000;
  const maxMinutes = numberOr0(vr.maxMinutes);
  const usedMinutes = maxMinutes - numberOr0(vr.remainingMs) / 60000;
  const line = 'Used: $' + spentUsd.toFixed(2) + ' of $' + maxUsd + ' subscription allowance, ' + usedMinutes.toFixed(1) + ' of ' + maxMinutes + ' minutes';
  return { line, spentUsd };
}

function leftOutLine(history: any[]): string | null {
  const seen = new Set<string>();
  for (const e of history) {
    const skipped: any[] = e && Array.isArray(e.skipped) ? e.skipped : [];
    for (const t of skipped) if (typeof t === 'string') seen.add(t);
  }
  const distinct = [...seen];
  if (distinct.length === 0) return null;
  const more = distinct.length > 10 ? ' and ' + (distinct.length - 10) + ' more' : '';
  return 'Left out: ' + distinct.slice(0, 10).join('; ') + more;
}

function summaryLines(s: Summary, usedLine: string): string[] {
  const reason = s.vr.reason ? String(s.vr.reason) : 'no reason given';
  return [
    String(s.vr.page ?? '') + ': ' + s.before + '% to ' + s.after + '% on average, ' + s.passing + ' of ' + s.total + ' cases at target',
    'Rounds: ' + s.kept + ' kept, ' + s.undone + ' undone',
    usedLine,
    'Stopped: ' + reason,
    'Pull request: ' + (s.pull ? String(s.pull) : 'none'),
    'Landing: ' + s.status + ', ' + (s.landing.note ?? '')
  ];
}

async function recordNote(deps: TrackerDeps, item: unknown, body: string): Promise<boolean> {
  try {
    await deps.tracker('note', { item, body });
    return true;
  } catch {
    return false;
  }
}

export async function executeRecordOutcome(input: Record<string, unknown>, deps: TrackerDeps): Promise<Record<string, unknown>> {
  const vr = inputField(input, 'validated-request');
  const landing = inputField(input, 'landing');
  const history: any[] = Array.isArray(vr.history) ? vr.history : [];
  const cases: any[] = vr.best && Array.isArray(vr.best.cases) ? vr.best.cases : [];
  const status = landing.status ?? null;
  const pull = inputField(input, 'published-pull').url ?? null;
  const summary: Summary = { vr, landing, status, pull, ...averages(history), passing: passingCount(cases), total: cases.length, ...roundCounts(history) };
  const spend = spendLine(vr);
  const lines = summaryLines(summary, spend.line);
  const leftOut = leftOutLine(history);
  if (leftOut !== null) lines.push(leftOut);
  const note = lines.join('\n');
  const noteRecorded = await recordNote(deps, vr.item, note);
  const { before, after, passing, total, kept, undone } = summary;
  return { outcome: { landed: status === 'merged', status, pull, before, after, passing, total, kept, undone, spentUsd: spend.spentUsd, note, noteRecorded } };
}
