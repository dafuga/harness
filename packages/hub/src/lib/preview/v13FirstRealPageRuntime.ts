// Shared runtime helpers for the first real-data Hub preview pages (NeedsYouList + NeedsYouAnswer).
// Used directly by the generated preview wrapper AND proven by unit tests.
import type { HomeOpenAsk, LinkedOpenAsks, LinkedSendResult } from './v13LinkedReadsAdapter';
import type { SessionReadOutcome } from './v13LinkedSession';
import { checkConfirmAuthorization, revokeConfirmToken, type ConfirmApprovalToken, type SensitiveConfirmKind } from './v13ConfirmToken';

export { CONFIRM_TOKEN_TTL_MS, consumeValidConfirmToken, issueConfirmToken, revokeConfirmToken, type ConfirmApprovalToken, type ConfirmTokenIdentity, type SensitiveConfirmKind } from './v13ConfirmToken';
export const FIRST_REAL_LIVE_PAGES: ReadonlySet<string> = new Set(['NeedsYouList', 'NeedsYouAnswer']);
/** Flip to true once the Mac app enforces confirmed on typed answers for confirm questions. */
export const typedAnswersForConfirm = false;
export const CONFIRM_TYPED_BLOCKED_MESSAGE = 'Please answer this one on your Mac or phone';

export function shouldShowConfirmTypedNotice(
	pageName: string,
	isLiveMode: boolean,
	ask: Pick<HomeOpenAsk, 'confirm'> | null | undefined,
	allowTypedForConfirm = typedAnswersForConfirm
): string | null {
	if (pageName !== 'NeedsYouAnswer' || !isLiveMode || !ask?.confirm || allowTypedForConfirm) return null;
	return CONFIRM_TYPED_BLOCKED_MESSAGE;
}

export function resolvePreviewDataMode(input: {
	envMode?: string | null;
	queryMode?: string | null;
	hostname?: string | null;
}): 'sample' | 'live' {
	const env = input.envMode?.trim().toLowerCase();
	if (env === 'live') return 'live';
	if (env === 'sample') return 'sample';
	const host = input.hostname?.trim().toLowerCase() ?? '';
	const isLocal = host === '127.0.0.1' || host === 'localhost';
	if (isLocal && input.queryMode?.trim().toLowerCase() === 'live') return 'live';
	return 'sample';
}

export interface LinkedSessionReader {
	readOpenAsks: () => Promise<SessionReadOutcome<LinkedOpenAsks>>;
	sendAnswer: (
		ask: HomeOpenAsk | null | undefined,
		input: { optionIndex?: number; freeText?: string; confirmed?: boolean; id?: string }
	) => Promise<LinkedSendResult>;
}

export async function readFirstRealPageLive(input: {
	pageName: string;
	itemId?: string | null;
	linked: LinkedSessionReader | null | undefined;
}): Promise<SessionReadOutcome<Record<string, unknown>>> {
	if (!FIRST_REAL_LIVE_PAGES.has(input.pageName)) {
		return {
			status: 'error',
			value: null,
			staleNotice: null,
			error: { state: 'not-connected', message: 'Not connected here yet', retryable: false }
		};
	}
	if (!input.linked) {
		return {
			status: 'error',
			value: null,
			staleNotice: null,
			error: { state: 'not-connected', message: 'Not connected here yet', retryable: true }
		};
	}
	const res = await input.linked.readOpenAsks();
	if (res.status !== 'ready' && res.status !== 'stale') return res;
	const unreadable = Number(res.value?.unreadable ?? 0);
	const readAt = typeof res.value?.readAt === 'string' ? res.value.readAt : new Date().toISOString();
	const rawAsks = Array.isArray(res.value?.asks)
		? res.value.asks.map((a) => ({
				...a,
				id: String(a?.itemId ?? ''),
				createdAt: a.since,
				updatedAt: a.since,
				syncedAt: readAt
			}))
		: [];
	const wantId = String(input.itemId ?? '').trim();
	const mapped: Record<string, unknown> =
		input.pageName === 'NeedsYouAnswer'
			? { ask: rawAsks.find((a) => String(a?.itemId ?? '') === wantId) ?? null, unreadable, readAt, sampleMode: false }
			: { asks: rawAsks, total: Number(res.value?.total ?? rawAsks.length), unreadable, readAt, sampleMode: false };
	return { ...res, value: mapped };
}

export interface AnswerSubmitPayload {
	option?: unknown;
	optionIndex?: unknown;
	text?: unknown;
	freeText?: unknown;
	customText?: unknown;
	reply?: unknown;
	confirmed?: unknown;
}

export interface PendingAnswerState {
	key: string;
	id: string | null;
}

export interface AnswerSubmitOutcome {
	ok: boolean;
	status: 'sent' | 'refused' | 'unconfirmed' | 'not-sent' | 'invalid' | 'confirm-required';
	id?: string;
	message: string;
	keepDraft: boolean;
	pending: PendingAnswerState;
	confirmToken: null;
}

function extractAnswerFields(payload: AnswerSubmitPayload | null | undefined) {
	const rawOpt = payload?.option ?? payload?.optionIndex;
	const optionIndex = typeof rawOpt === 'number' && Number.isFinite(rawOpt) ? rawOpt : undefined;
	const rawText = payload?.text ?? payload?.freeText ?? payload?.customText ?? payload?.reply;
	const freeText = typeof rawText === 'string' && rawText.trim() ? rawText.trim() : undefined;
	return { optionIndex, freeText, confirmed: payload?.confirmed === true };
}

function classifyTypedAnswer(
	ask: HomeOpenAsk | null | undefined,
	optionIndex: number | undefined,
	freeText: string | undefined
): { isTyped: boolean; effectiveOptionIndex: number | undefined; effectiveFreeText: string | undefined } {
	const options = Array.isArray(ask?.options) ? ask.options : [];
	const hasValidOption =
		typeof optionIndex === 'number' && Number.isInteger(optionIndex) && optionIndex >= 0 && optionIndex < options.length;
	if (!hasValidOption) {
		return { isTyped: Boolean(freeText), effectiveOptionIndex: undefined, effectiveFreeText: freeText };
	}
	const optLabel = String(options[optionIndex]?.label ?? '').trim();
	if (!freeText || freeText === optLabel) {
		return { isTyped: false, effectiveOptionIndex: optionIndex, effectiveFreeText: undefined };
	}
	return { isTyped: true, effectiveOptionIndex: undefined, effectiveFreeText: freeText };
}

export async function submitFirstRealPageAnswer(input: {
	ask: HomeOpenAsk | null | undefined;
	itemIdFallback?: string | null;
	payload: AnswerSubmitPayload | null | undefined;
	linked: Pick<LinkedSessionReader, 'sendAnswer'> | null | undefined;
	pending: PendingAnswerState;
	confirmToken?: ConfirmApprovalToken | null;
	now?: number;
	allowTypedForConfirm?: boolean;
}): Promise<AnswerSubmitOutcome> {
	if (!input.linked) {
		return { ok: false, status: 'not-sent', message: 'Not connected here yet', keepDraft: true, pending: input.pending, confirmToken: null };
	}
	const { optionIndex, freeText, confirmed } = extractAnswerFields(input.payload);
	const { isTyped, effectiveOptionIndex, effectiveFreeText } = classifyTypedAnswer(input.ask, optionIndex, freeText);
	const confirmKind = input.ask?.confirm as SensitiveConfirmKind | undefined;
	const needsConfirm = Boolean(confirmKind);
	if (needsConfirm && isTyped) {
		revokeConfirmToken(input.confirmToken);
		return {
			ok: false,
			status: 'confirm-required',
			message: CONFIRM_TYPED_BLOCKED_MESSAGE,
			keepDraft: true,
			pending: input.pending,
			confirmToken: null
		};
	}
	const optionLabel =
		typeof effectiveOptionIndex === 'number'
			? String(input.ask?.options?.[effectiveOptionIndex]?.label ?? '').trim()
			: '';
	if (
		!checkConfirmAuthorization({
			confirmKind,
			confirmed,
			isTyped,
			itemId: String(input.ask?.itemId ?? ''),
			question: String(input.ask?.question ?? ''),
			version: String(input.ask?.since ?? ''),
			optionIndex: effectiveOptionIndex,
			optionLabel,
			token: input.confirmToken,
			now: input.now
		})
	) {
		return {
			ok: false,
			status: 'confirm-required',
			message: 'This one needs a second confirmation. Please confirm before sending.',
			keepDraft: true,
			pending: input.pending,
			confirmToken: null
		};
	}
	const ansKey = `${String(input.ask?.itemId ?? input.itemIdFallback ?? '')}:${effectiveOptionIndex ?? effectiveFreeText ?? ''}`;
	const reuseId = input.pending.key === ansKey ? (input.pending.id ?? undefined) : undefined;
	const sendRes = await input.linked.sendAnswer(input.ask, {
		optionIndex: effectiveOptionIndex,
		freeText: effectiveFreeText,
		...(needsConfirm ? { confirmed: true } : {}),
		id: reuseId
	});
	if (sendRes.ok) {
		return { ok: true, status: 'sent', id: sendRes.id, message: sendRes.message, keepDraft: false, pending: { key: '', id: null }, confirmToken: null };
	}
	return {
		ok: false,
		status: sendRes.status,
		id: sendRes.id,
		message: sendRes.message,
		keepDraft: true,
		pending: { key: ansKey, id: sendRes.id ?? reuseId ?? null },
		confirmToken: null
	};
}
