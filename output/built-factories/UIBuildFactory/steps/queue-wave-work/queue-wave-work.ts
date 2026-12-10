function makeError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function textValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}
function lowered(value: unknown): string {
  const found = textValue(value);
  return found ? found.toLowerCase() : '';
}
function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
function stringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const out: string[] = [];
  for (const item of value) {
    const text = textValue(item);
    if (!text) return undefined;
    out.push(text);
  }
  return out;
}
function isReused(entry: Record<string, unknown>): boolean {
  if (entry.reused === true || entry.reuse === true) return true;
  const settledStatus = lowered(entry.settledStatus);
  if (settledStatus === 'reused' || settledStatus === 'reuse' || settledStatus === 'existing') return true;
  const settledAction = lowered(entry.settledAction);
  if (settledAction === 'reuse' || settledAction === 'reused' || settledAction === 'existing') return true;
  const status = lowered(entry.status);
  return status === 'reused' || status === 'existing';
}
interface PreparedEntry {
  part: string;
  item: string;
  title: string;
  page: string | undefined;
  target: string;
  receipt: string | undefined;
  path: string | undefined;
  reused: boolean;
}
function layoutPartsFromJudge(judge: Record<string, unknown>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const pushPart = (part: string) => {
    if (!seen.has(part)) { seen.add(part); out.push(part); }
  };
  const layoutRaw = judge.layout;
  if (isRecord(layoutRaw)) {
    const parts = stringList(layoutRaw.parts);
    if (parts) parts.forEach(pushPart);
  }
  const rows = judge['judge-rows'];
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (isRecord(row)) {
        const part = textValue(row.part);
        if (part) pushPart(part);
      }
    }
  }
  if (out.length === 0) {
    const parts = stringList(judge.parts);
    if (parts) parts.forEach(pushPart);
  }
  return out;
}
export async function executeQueueWaveWork(input: Record<string, unknown>, deps: { budget: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; task: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tester: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) throw makeError('INVALID_BUILD_REQUEST', 'Input must contain dependency-waves, judge-config, and prepared-targets.');
  const wavesRaw = input['dependency-waves'];
  const judgeRaw = input['judge-config'];
  const preparedRaw = input['prepared-targets'];
  if (wavesRaw === undefined || judgeRaw === undefined || preparedRaw === undefined) throw makeError('INVALID_BUILD_REQUEST', 'Missing required input: dependency-waves, judge-config, and prepared-targets are required.');
  if (!Array.isArray(wavesRaw) || wavesRaw.length === 0) throw makeError('INVALID_BUILD_REQUEST', 'dependency-waves must be a non-empty array of waves.');
  const waves: string[][] = [];
  for (const waveRaw of wavesRaw) {
    const wave = stringList(waveRaw);
    if (!wave) throw makeError('INVALID_BUILD_REQUEST', 'Each dependency wave must be a non-empty array of part names.');
    waves.push(wave);
  }
  if (!isRecord(judgeRaw)) throw makeError('INVALID_BUILD_REQUEST', 'judge-config must be an object.');
  if (judgeRaw.parts !== undefined && !stringList(judgeRaw.parts)) throw makeError('INVALID_BUILD_REQUEST', 'judge-config parts must be an array of part names.');
  const layoutRawMain = judgeRaw.layout;
  if (layoutRawMain !== undefined && !isRecord(layoutRawMain)) throw makeError('INVALID_BUILD_REQUEST', 'judge-config layout must be an object.');
  if (!Array.isArray(preparedRaw) || preparedRaw.length === 0) throw makeError('INVALID_BUILD_REQUEST', 'prepared-targets must be a non-empty array.');
  const prepared: PreparedEntry[] = [];
  const byPart = new Map<string, PreparedEntry>();
  for (const rawEntry of preparedRaw) {
    if (!isRecord(rawEntry)) throw makeError('INVALID_BUILD_REQUEST', 'Each prepared target must be an object.');
    const part = textValue(rawEntry.part) || textValue(rawEntry.item);
    if (!part) throw makeError('INVALID_BUILD_REQUEST', 'Each prepared target must name a part or item.');
    const entry: PreparedEntry = { part, item: textValue(rawEntry.item) || part, title: textValue(rawEntry.title) || 'Build ' + part, page: textValue(rawEntry.page), target: textValue(rawEntry.target) || textValue(rawEntry.receipt) || textValue(rawEntry.path) || part, receipt: textValue(rawEntry.receipt), path: textValue(rawEntry.path), reused: isReused(rawEntry) };
    prepared.push(entry);
    if (!byPart.has(entry.part)) byPart.set(entry.part, entry);
    if (!byPart.has(entry.item)) byPart.set(entry.item, entry);
  }
  for (const wave of waves) {
    for (const part of wave) {
      if (!byPart.has(part)) throw makeError('ITEM_NOT_FOUND', 'No prepared target found for part ' + part + '.');
    }
  }
  const budgets: { wave: number; amountUsd: number; budgetUsd: number; affordable: boolean }[] = [];
  for (let waveIndex = 0; waveIndex < waves.length; waveIndex++) {
    const wave = waves[waveIndex];
    const pages = new Set<string>();
    for (const part of wave) {
      const entry = byPart.get(part);
      pages.add(entry && entry.page ? entry.page : part);
    }
    const pageCount = pages.size > 0 ? pages.size : wave.length;
    const budgetUsd = pageCount * 5;
    const amountUsd = budgetUsd;
    let budgetResult: Record<string, unknown> = {};
    try {
      budgetResult = await deps.budget('check', { amountUsd, budgetUsd });
    } catch (error) {
      throw makeError('BUDGET_EXHAUSTED', errorMessage(error, 'Budget check failed for wave ' + (waveIndex + 1) + '.'));
    }
    if (!isRecord(budgetResult) || budgetResult.affordable === false || budgetResult.ok === false) {
      throw makeError('BUDGET_EXHAUSTED', 'Wave ' + (waveIndex + 1) + ' is unaffordable within the $5 per page budget.');
    }
    budgets.push({ wave: waveIndex, amountUsd, budgetUsd, affordable: true });
  }
  let existing = prepared.filter((entry) => entry.reused);
  if (existing.length === 0) {
    const layoutEnabled = isRecord(layoutRawMain) ? layoutRawMain.enabled !== false : true;
    if (layoutEnabled) {
      const fallback: PreparedEntry[] = [];
      const seenParts = new Set<string>();
      for (const partName of layoutPartsFromJudge(judgeRaw)) {
        const entry = byPart.get(partName);
        if (entry && !seenParts.has(entry.part)) { seenParts.add(entry.part); fallback.push(entry); }
      }
      existing = fallback;
    }
  }
  const existingVerdicts: Record<string, unknown>[] = [];
  for (const entry of existing) {
    let testerResult: Record<string, unknown> = {};
    try {
      testerResult = await deps.tester('run', { target: entry.target, command: 'settleExisting judge existing layout as-is for ' + entry.part });
    } catch (error) {
      throw makeError('PAGE_TEST_FAILED', errorMessage(error, 'Tester failed while judging existing layout part ' + entry.part + '.'));
    }
    if (!isRecord(testerResult) || testerResult.passed === false || testerResult.ok === false) {
      throw makeError('PAGE_TEST_FAILED', 'Tester failed while judging existing layout part ' + entry.part + ' as-is.');
    }
    existingVerdicts.push({ part: entry.part, item: entry.item, page: entry.page || entry.part, target: entry.target, path: entry.path || entry.target, status: 'passed', passed: true, verdict: 'existing-layout-ok' });
  }
  const waveContracts: Record<string, unknown>[] = [];
  for (let waveIndex = 0; waveIndex < waves.length; waveIndex++) {
    const contracts: Record<string, unknown>[] = [];
    for (const part of waves[waveIndex]) {
      const entry = byPart.get(part);
      if (!entry) throw makeError('ITEM_NOT_FOUND', 'No prepared target found for part ' + part + '.');
      if (entry.reused) continue;
      const title = entry.title;
      const body = 'Module-task contract for ' + entry.part + ' in wave ' + (waveIndex + 1) + '. Page: ' + (entry.page || entry.part) + '. Target: ' + entry.target + '. Budget: $5 per page; wave budget $' + budgets[waveIndex].budgetUsd + '.';
      let taskResult: Record<string, unknown> = {};
      try {
        taskResult = await deps.task('add', { title, body });
      } catch (error) {
        throw makeError('INVALID_BUILD_REQUEST', errorMessage(error, 'Task queue failed for part ' + entry.part + '.'));
      }
      if (!isRecord(taskResult) || taskResult.ok === false) throw makeError('INVALID_BUILD_REQUEST', 'Task queue failed for part ' + entry.part + '.');
      const taskId = typeof taskResult.id === 'string' || typeof taskResult.id === 'number' ? taskResult.id : '';
      contracts.push({ part: entry.part, item: entry.item, title, page: entry.page || entry.part, target: entry.target, receipt: entry.receipt || entry.target, taskId, id: taskId, wave: waveIndex });
    }
    waveContracts.push({ wave: waveIndex, index: waveIndex, parts: waves[waveIndex], contracts, budgetUsd: budgets[waveIndex].budgetUsd, amountUsd: budgets[waveIndex].amountUsd, affordable: true });
  }
  return { 'wave-contracts': waveContracts, 'existing-layout-verdicts': existingVerdicts };
}