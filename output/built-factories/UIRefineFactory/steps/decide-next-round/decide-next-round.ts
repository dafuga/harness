type Rec = Record<string, unknown>;

const isGood = (c: Rec): boolean => c?.passed === true && c?.error === null && c?.dataDiffers === false;
const isOpen = (c: Rec): boolean =>
  typeof c?.match === 'number' && c?.passed === false && c?.error === null && c?.dataDiffers === false;
const helped = (h: Rec): boolean => h?.kept === true && typeof h?.gain === 'number' && (h.gain as number) >= 0.5;

function decision(action: string, reason: string): Rec {
  return { decision: { action, reason } };
}

function readHistory(roundResult: Rec, validatedRequest: Rec): Rec[] {
  if (Array.isArray(roundResult?.history)) return roundResult.history as Rec[];
  return Array.isArray(validatedRequest?.history) ? (validatedRequest.history as Rec[]) : [];
}

function reviewClosedCases(cases: Rec[]): Rec {
  const dataIds = cases.filter((c) => c?.dataDiffers === true).map((c) => String(c?.id ?? ''));
  if (dataIds.length > 0) return decision('review', 'Test data differs in ' + dataIds.join(', '));
  const errorIds = cases.filter((c) => c?.error !== null && c?.error !== undefined).map((c) => String(c?.id ?? ''));
  return decision('review', 'Errors in ' + errorIds.join(', '));
}

function budgetReason(validatedRequest: Rec): string | null {
  const round = validatedRequest?.round;
  const maxRounds = validatedRequest?.maxRounds;
  if (typeof round === 'number' && typeof maxRounds === 'number' && round >= maxRounds) {
    return 'All ' + String(maxRounds) + ' rounds are used';
  }
  const remainingUsd = validatedRequest?.remainingUsd;
  if (typeof remainingUsd === 'number' && remainingUsd <= 0) return "The page's money is used up";
  const remainingMs = validatedRequest?.remainingMs;
  if (typeof remainingMs === 'number' && remainingMs <= 0) return "The page's time is used up";
  return null;
}

function markupStalled(history: Rec[]): boolean {
  const eligible = history.filter((h) => typeof h?.round === 'number' && (h.round as number) >= 1);
  const lastTwo = eligible.slice(-2);
  return lastTwo.length === 2 && lastTwo.every((h) => h?.kind === 'markup') && !lastTwo.some(helped);
}

export async function executeDecideNextRound(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const validatedRequest = (input?.['validated-request'] ?? {}) as Rec;
  const roundResult = (input?.['round-result'] ?? {}) as Rec;
  const best = (roundResult?.best ?? {}) as Rec;
  const cases: Rec[] = Array.isArray(best?.cases) ? (best.cases as Rec[]) : [];
  if (cases.every(isGood)) return decision('land', 'Every case reaches its target');
  const openCases = cases.filter(isOpen);
  if (openCases.length === 0) return reviewClosedCases(cases);
  const budget = budgetReason(validatedRequest);
  if (budget !== null) return decision('review', budget);
  if (markupStalled(readHistory(roundResult, validatedRequest))) {
    return decision('review', 'Two rounds of style and of markup edits did not help');
  }
  return decision('again', String(openCases.length) + ' cases are below target');
}
