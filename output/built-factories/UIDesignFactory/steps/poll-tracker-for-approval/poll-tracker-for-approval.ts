const POLL_INTERVAL_MS = 2000;
const MAX_POLLS = 3;
const KNOWN_ERROR_CODES: readonly string[] = ['INVALID_REQUEST', 'PAID_CALL_REFUSED_IN_MOCK', 'PREFLIGHT_FAILED', 'BUDGET_CAP_HIT', 'SELF_CHECK_NOT_CLEAN', 'PUBLISH_FAILED'];

type CodedError = Error & { code: string; state?: string };

function makeCodedError(code: string, message: string, state?: string): CodedError {
  const err = new Error(message) as CodedError;
  err.code = code;
  if (state !== undefined) {
    err.state = state;
  }
  return err;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

async function sleep(ms: number): Promise<void> {
  if (typeof setTimeout !== 'function') {
    return;
  }
  await new Promise<void>((resolve) => {
    setTimeout(() => resolve(), ms);
  });
}

function reviewRequest(input: Record<string, unknown>) {
  if (!isRecord(input)) {
    throw makeCodedError('INVALID_REQUEST', 'Input must be an object.');
  }
  const publishedCommit = textValue(input['published-commit']);
  if (publishedCommit.length === 0) {
    throw makeCodedError('INVALID_REQUEST', 'published-commit must be a non-empty string.');
  }
  const trackerItem = textValue(input['tracker-item']);
  if (trackerItem.length === 0) {
    throw makeCodedError('INVALID_REQUEST', 'tracker-item must be a non-empty string.');
  }
  const validatedRequestRaw = input['validated-request'];
  if (!isRecord(validatedRequestRaw)) {
    throw makeCodedError('INVALID_REQUEST', 'validated-request must be an object.');
  }
  const pageName = textValue(validatedRequestRaw['page-name']);
  if (pageName.length === 0) {
    throw makeCodedError('INVALID_REQUEST', 'validated-request page-name must be a non-empty string.');
  }
  const canvasName = textValue(validatedRequestRaw['canvas-name']);
  if (canvasName.length === 0) {
    throw makeCodedError('INVALID_REQUEST', 'validated-request canvas-name must be a non-empty string.');
  }
  const budgetRaw = validatedRequestRaw['budget-usd'];
  if (typeof budgetRaw !== 'number' || !Number.isFinite(budgetRaw) || budgetRaw < 0) {
    throw makeCodedError('INVALID_REQUEST', 'validated-request budget-usd must be a finite non-negative number.');
  }
  const budgetUsd: number = budgetRaw;
  return { publishedCommit, trackerItem, pageName, canvasName, budgetUsd, mock: validatedRequestRaw.mock === true };
}

function outcomeFor(request: ReturnType<typeof reviewRequest>) {
  const { publishedCommit, trackerItem, pageName, canvasName, budgetUsd, mock } = request;
  // A true mock flag in validated-request is normal here. The tracker read goes through deps, and mock guards belong to the deps adapters.
  return (state: string, approved: boolean, attemptsCount: number, contentText: string, reason: string, errorCode?: string): Record<string, unknown> => {
    const reviewOutcome: Record<string, unknown> = {
      state, mock,
      status: state,
      'published-commit': publishedCommit,
      commit: publishedCommit,
      'tracker-item': trackerItem,
      approved: approved,
      'handoff-to': approved ? 'plan-and-build' : null,
      attempts: attemptsCount,
      'poll-interval-ms': POLL_INTERVAL_MS,
      'page-name': pageName,
      'canvas-name': canvasName,
      'budget-usd': budgetUsd,
      reason: reason,
    };
    if (contentText.length > 0) {
      reviewOutcome['tracker-content'] = contentText;
    }
    if (errorCode !== undefined) {
      reviewOutcome['error'] = errorCode;
    }
    return { 'review-outcome': reviewOutcome };
  };
}

// Bind the decision and the complete commit on the same pinned line. Other notes
// may mention unrelated reviews, previously published commits or approval requests.
function pinnedDecision(content: string, commit: string) {
  if (/\b(?:unapproved|not (?:yet )?approved?|no approval|(?:pending|awaiting) approval|approval (?:pending|withdrawn|revoked)|changes requested)\b/i.test(content)) return;
  const lines = content.split(/\r?\n/).map(line => line.trim());
  const pins = lines.filter(line => /^(?:status:\s*existing-approved\.\s*(?:the )?)?pinned\b/i.test(line));
  if (pins.length !== 1) return;
  const pin = pins[0].toLowerCase();
  const match = pin.match(/^(status:\s*existing-approved\.\s*(?:the )?)?pinned(?: reviewer comment)?\s*:?\s+approved?\s+(?:for commit )?([a-f0-9]{7,64})(?=$|\.(?:\s|$)| was recorded\b)/);
  if (!match || match[2] !== commit.toLowerCase()) return;
  return match[1] ? 'existing-approved' : 'approved-handoff';
}

export async function executePollTrackerForApproval(input: Record<string, unknown>, deps: { tracker: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const request = reviewRequest(input);
  const { publishedCommit, trackerItem, budgetUsd } = request;
  const buildReviewOutcome = outcomeFor(request);
  if (publishedCommit === 'no-publish') {
    return buildReviewOutcome('awaiting-review', false, 0, '', 'Local design has no published commit to approve.');
  }
  if (budgetUsd <= 0) {
    return buildReviewOutcome('budget-capped', false, 0, '', 'Budget cap hit before hand-off to plan-and-build.', 'BUDGET_CAP_HIT');
  }
  let lastContent = '';
  for (let attemptIndex = 0; attemptIndex < MAX_POLLS; attemptIndex += 1) {
    const attemptsCount = attemptIndex + 1;
    const contentText = await readReview(trackerItem, deps);
    lastContent = contentText;
    const lower = contentText.toLowerCase();
    const budgetCappedText = lower.includes('budget-capped') || lower.includes('budget cap hit') || lower.includes('budget-cap-hit') || lower.includes('budget exceeded');
    if (budgetCappedText) {
      return buildReviewOutcome('budget-capped', false, attemptsCount, contentText, 'Tracker reported a budget cap before hand-off to plan-and-build.', 'BUDGET_CAP_HIT');
    }
    const decision = pinnedDecision(contentText, publishedCommit);
    if (decision === 'existing-approved') {
      return buildReviewOutcome('existing-approved', true, attemptsCount, contentText, 'Tracker already records approval for the published commit.');
    }
    if (decision === 'approved-handoff') {
      return buildReviewOutcome('approved-handoff', true, attemptsCount, contentText, 'Pinned approval for the published commit found in tracker; hand off to plan and build.');
    }
    if (attemptIndex < MAX_POLLS - 1) {
      await sleep(POLL_INTERVAL_MS);
    }
  }
  return buildReviewOutcome('awaiting-review', false, MAX_POLLS, lastContent, 'No pinned approval for the published commit was found while polling; stopping in awaiting-review.');
}

async function readReview(trackerItem: string, deps: Parameters<typeof executePollTrackerForApproval>[1]) {
  let reply: Record<string, unknown>;
  try {
    reply = await deps.tracker('read', { item: trackerItem });
  } catch (caught) {
    let rawCode: unknown = undefined;
    if (typeof caught === 'object' && caught !== null) {
      rawCode = (caught as { code?: unknown }).code;
    }
    const code = typeof rawCode === 'string' && KNOWN_ERROR_CODES.includes(rawCode) ? rawCode : 'PREFLIGHT_FAILED';
    const message = caught instanceof Error && caught.message.length > 0 ? caught.message : 'Tracker read failed.';
    throw makeCodedError(code, message, 'failed');
  }
  if (!isRecord(reply)) {
    throw makeCodedError('PREFLIGHT_FAILED', 'Tracker read returned no text content.', 'failed');
  }
  const rawContent: unknown = reply.content;
  if (typeof rawContent !== 'string') {
    throw makeCodedError('PREFLIGHT_FAILED', 'Tracker read returned no text content.', 'failed');
  }
  return rawContent;
}
