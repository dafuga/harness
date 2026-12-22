export async function executeRecordOutcome(input: Record<string, unknown>, deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const vr = ((input && typeof input === 'object' ? input['validated-request'] : undefined) ?? {}) as Record<string, any>;
  const pp = ((input && typeof input === 'object' ? input['published-pull'] : undefined) ?? {}) as Record<string, any>;
  const landing = ((input && typeof input === 'object' ? input['landing'] : undefined) ?? {}) as Record<string, any>;
  const history: any[] = Array.isArray(vr.history) ? vr.history : [];
  const keptEntries = history.filter((e: any) => e && e.kept === true);
  const before = keptEntries.length ? (typeof keptEntries[0].average === 'number' ? keptEntries[0].average : 0) : 0;
  const after = keptEntries.length ? (typeof keptEntries[keptEntries.length - 1].average === 'number' ? keptEntries[keptEntries.length - 1].average : 0) : 0;
  let kept = 0;
  let undone = 0;
  for (const e of history) {
    if (e && typeof e.round === 'number' && e.round >= 1) {
      if (e.kept === true) kept++; else undone++;
    }
  }
  const cases: any[] = vr.best && Array.isArray(vr.best.cases) ? vr.best.cases : [];
  const total = cases.length;
  let passing = 0;
  for (const c of cases) {
    if (c && c.passed === true && c.error === null && c.dataDiffers === false) passing++;
  }
  const maxUsd = typeof vr.maxUsd === 'number' ? vr.maxUsd : 0;
  const remainingUsd = typeof vr.remainingUsd === 'number' ? vr.remainingUsd : 0;
  const spentUsd = Math.round((maxUsd - remainingUsd) * 10000) / 10000;
  const maxMinutes = typeof vr.maxMinutes === 'number' ? vr.maxMinutes : 0;
  const remainingMs = typeof vr.remainingMs === 'number' ? vr.remainingMs : 0;
  const usedMinutes = maxMinutes - remainingMs / 60000;
  const status = landing.status ?? null;
  const landed = status === 'merged';
  const pull = pp.url ?? null;
  const page = vr.page ?? '';
  const reason = vr.reason ? String(vr.reason) : 'no reason given';
  const pullText = pull ? String(pull) : 'none';
  const landingNote = landing.note ?? '';
  const lines: string[] = [];
  lines.push(String(page) + ': ' + before + '% to ' + after + '% on average, ' + passing + ' of ' + total + ' cases at target');
  lines.push('Rounds: ' + kept + ' kept, ' + undone + ' undone');
  lines.push('Used: $' + spentUsd.toFixed(2) + ' of $' + maxUsd + ' subscription allowance, ' + usedMinutes.toFixed(1) + ' of ' + maxMinutes + ' minutes');
  lines.push('Stopped: ' + reason);
  lines.push('Pull request: ' + pullText);
  lines.push('Landing: ' + status + ', ' + landingNote);
  const seen = new Set<string>();
  const distinct: string[] = [];
  for (const e of history) {
    const skipped: any[] = e && Array.isArray(e.skipped) ? e.skipped : [];
    for (const t of skipped) {
      if (typeof t !== 'string') continue;
      if (seen.has(t)) continue;
      seen.add(t);
      distinct.push(t);
    }
  }
  if (distinct.length > 0) {
    let line = 'Left out: ' + distinct.slice(0, 10).join('; ');
    if (distinct.length > 10) line += ' and ' + (distinct.length - 10) + ' more';
    lines.push(line);
  }
  const note = lines.join('\n');
  let noteRecorded = false;
  try {
    await deps.tracker('note', { item: vr.item, body: note });
    noteRecorded = true;
  } catch {
    noteRecorded = false;
  }
  return { outcome: { landed, status, pull, before, after, passing, total, kept, undone, spentUsd, note, noteRecorded } };
}
