export async function executeDecideNextRound(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const validatedRequest = (input?.['validated-request'] ?? {}) as Record<string, unknown>;
  const roundResult = (input?.['round-result'] ?? {}) as Record<string, unknown>;
  const best = (roundResult?.best ?? {}) as Record<string, unknown>;
  const cases: Record<string, unknown>[] = Array.isArray(best?.cases)
    ? (best.cases as Record<string, unknown>[])
    : [];
  const historyRaw = Array.isArray(roundResult?.history)
    ? (roundResult.history as Record<string, unknown>[])
    : Array.isArray(validatedRequest?.history)
      ? (validatedRequest.history as Record<string, unknown>[])
      : [];

  const isGood = (c: Record<string, unknown>): boolean =>
    c?.passed === true && c?.error === null && c?.dataDiffers === false;
  const isOpen = (c: Record<string, unknown>): boolean =>
    typeof c?.match === 'number' && c?.passed === false && c?.error === null && c?.dataDiffers === false;
  const helped = (h: Record<string, unknown>): boolean =>
    h?.kept === true && typeof h?.gain === 'number' && (h.gain as number) >= 0.5;

  if (cases.every(isGood)) {
    return { decision: { action: 'land', reason: 'Every case reaches its target' } };
  }

  const openCases = cases.filter(isOpen);
  if (openCases.length === 0) {
    const dataIds = cases.filter((c) => c?.dataDiffers === true).map((c) => String(c?.id ?? ''));
    if (dataIds.length > 0) {
      return { decision: { action: 'review', reason: 'Test data differs in ' + dataIds.join(', ') } };
    }
    const errorIds = cases.filter((c) => c?.error !== null && c?.error !== undefined).map((c) => String(c?.id ?? ''));
    return { decision: { action: 'review', reason: 'Errors in ' + errorIds.join(', ') } };
  }

  const round = validatedRequest?.round;
  const maxRounds = validatedRequest?.maxRounds;
  if (typeof round === 'number' && typeof maxRounds === 'number' && round >= maxRounds) {
    return { decision: { action: 'review', reason: 'All ' + String(maxRounds) + ' rounds are used' } };
  }

  const remainingUsd = validatedRequest?.remainingUsd;
  if (typeof remainingUsd === 'number' && remainingUsd <= 0) {
    return { decision: { action: 'review', reason: "The page's money is used up" } };
  }

  const remainingMs = validatedRequest?.remainingMs;
  if (typeof remainingMs === 'number' && remainingMs <= 0) {
    return { decision: { action: 'review', reason: "The page's time is used up" } };
  }

  const eligible = historyRaw.filter((h) => typeof h?.round === 'number' && (h.round as number) >= 1);
  const lastTwo = eligible.slice(-2);
  if (
    lastTwo.length === 2 &&
    lastTwo.every((h) => h?.kind === 'markup') &&
    !lastTwo.some(helped)
  ) {
    return { decision: { action: 'review', reason: 'Two rounds of style and of markup edits did not help' } };
  }

  return { decision: { action: 'again', reason: String(openCases.length) + ' cases are below target' } };
}
