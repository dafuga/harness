type AnyRecord = Record<string, unknown>;

function makeError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(value: AnyRecord, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function pickInput(input: AnyRecord, primary: string, alternatives: string[]): unknown {
  if (hasOwn(input, primary)) return input[primary];
  for (const key of alternatives) {
    if (hasOwn(input, key)) return input[key];
  }
  return undefined;
}

function asString(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function asNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function selectedIdentifiers(selected: unknown): string[] {
  const ids: string[] = [];
  const push = (value: unknown): void => {
    const text = asString(value);
    if (text !== '' && !ids.includes(text)) ids.push(text);
  };
  if (typeof selected === 'string' || typeof selected === 'number') {
    push(selected);
    return ids;
  }
  if (isRecord(selected)) {
    push(selected['id']);
    push(selected['planId']);
    push(selected['plan-id']);
    push(selected['selectedPlanId']);
    push(selected['selected-plan-id']);
    push(selected['path']);
    push(selected['planPath']);
    push(selected['title']);
    push(selected['name']);
    push(selected['summaryText']);
  }
  return ids;
}

function cardIdentifiers(card: AnyRecord): string[] {
  const ids: string[] = [];
  const push = (value: unknown): void => {
    const text = asString(value);
    if (text !== '' && !ids.includes(text)) ids.push(text);
  };
  push(card['id']);
  push(card['planId']);
  push(card['path']);
  push(card['planPath']);
  push(card['title']);
  push(card['name']);
  return ids;
}

function pickArrayField(card: AnyRecord, detail: AnyRecord | null, names: string[]): unknown[] {
  for (const name of names) {
    if (detail !== null && Array.isArray(detail[name])) return detail[name] as unknown[];
    if (Array.isArray(card[name])) return card[name] as unknown[];
  }
  return [];
}

export async function executeLoadPlanDetail(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const source: AnyRecord = isRecord(input) ? input : {};
  const rawCards = pickInput(source, 'plan-summary-cards', ['planSummaryCards', 'plan_summary_cards', 'plans', 'summaryCards']);
  const cards = asArray(rawCards);
  if (cards.length === 0) {
    throw makeError('EMPTY_PLANS', 'plan-summary-cards is empty or missing');
  }
  const selected = pickInput(source, 'selected-plan', ['selectedPlan', 'selected_plan', 'selectedPlanId', 'planId', 'plan']);
  const wanted = selectedIdentifiers(selected);
  if (wanted.length === 0) {
    throw makeError('PLAN_UNAVAILABLE', 'selected-plan is missing');
  }
  let matched: AnyRecord | null = null;
  for (const entry of cards) {
    if (!isRecord(entry)) continue;
    const candidates = cardIdentifiers(entry);
    if (candidates.some((candidate) => wanted.includes(candidate))) {
      matched = entry;
      break;
    }
  }
  if (matched === null) {
    throw makeError('PLAN_UNAVAILABLE', 'selected-plan is not available in plan-summary-cards');
  }
  const card: AnyRecord = matched;
  const detail: AnyRecord | null = isRecord(card['detail']) ? card['detail'] : isRecord(card['planDetail']) ? card['planDetail'] : null;
  const progressRaw: AnyRecord = isRecord(card['progress']) ? (card['progress'] as AnyRecord) : detail !== null && isRecord(detail['progress']) ? (detail['progress'] as AnyRecord) : {};
  const openSteps = pickArrayField(card, detail, ['openSteps', 'open_steps', 'steps']);
  const totalTickets = asNumber(card['totalTickets'] ?? progressRaw['totalTickets'], openSteps.length);
  const completedTickets = asNumber(card['completedTickets'] ?? progressRaw['completedTickets'], 0);
  const pendingTickets = asNumber(card['pendingTickets'] ?? progressRaw['pendingTickets'], Math.max(totalTickets - completedTickets, 0));
  const progressPercent = asNumber(card['progressPercent'] ?? progressRaw['progressPercent'], totalTickets > 0 ? Math.round((completedTickets / totalTickets) * 100) : 0);
  const title = asString(card['title'] ?? card['name']);
  const progressText = asString(card['progressText'] ?? progressRaw['progressText']) || asString(card['doneText']) || ('done ' + String(completedTickets) + ' of ' + String(totalTickets));
  const summaryText = asString(card['summaryText']) || (title !== '' ? title + ' \u2014 ' + progressText + ' (' + String(progressPercent) + '%)' : progressText + ' (' + String(progressPercent) + '%)');
  let sections = pickArrayField(card, detail, ['sections', 'detailSections', 'planSections']);
  if (sections.length === 0) {
    sections = [{ id: 'overview', heading: 'Overview', title: 'Overview', content: summaryText, text: summaryText }];
  }
  const decisions = pickArrayField(card, detail, ['decisions', 'planDecisions', 'decisionItems']);
  let checklistItems = pickArrayField(card, detail, ['checklistItems', 'checklist', 'checklist_items', 'checkItems']);
  if (checklistItems.length === 0 && openSteps.length > 0) {
    checklistItems = openSteps.map((entry) => {
      if (isRecord(entry)) {
        const status = asString(entry['status'] ?? entry['state']);
        const done = status === 'done' || status === 'completed' || status === 'complete' || entry['done'] === true || entry['checked'] === true;
        return { id: asString(entry['id']), title: asString(entry['title'] ?? entry['name']), status: status, done: done, checked: done };
      }
      return { id: '', title: asString(entry), status: '', done: false, checked: false };
    });
  }
  const planDetail: AnyRecord = {
    id: asString(card['id'] ?? card['planId']) || wanted[0],
    title: title,
    path: asString(card['path'] ?? card['planPath']),
    totalTickets: totalTickets,
    completedTickets: completedTickets,
    pendingTickets: pendingTickets,
    progressPercent: progressPercent,
    progress: { totalTickets: totalTickets, completedTickets: completedTickets, pendingTickets: pendingTickets, progressPercent: progressPercent },
    progressText: progressText,
    doneText: progressText,
    summaryText: summaryText,
    openStepsCount: asNumber(card['openStepsCount'], openSteps.length),
    openSteps: openSteps,
    sections: sections,
    decisions: decisions,
    checklistItems: checklistItems,
    checklist: checklistItems,
  };
  return { 'plan-detail': planDetail };
}
