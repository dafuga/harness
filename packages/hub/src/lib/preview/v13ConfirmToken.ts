// Single-use, fresh confirmation approval token for sensitive NeedsYou answers (deploy / money / secret).
// Positive WeakSet whitelist rejects clones; optional trusted Event binding requires eventPhase !== 0.

export const CONFIRM_TOKEN_TTL_MS = 60_000;

export type SensitiveConfirmKind = 'deploy' | 'money' | 'secret';

export interface ConfirmApprovalToken {
	readonly itemId: string;
	readonly confirm: SensitiveConfirmKind;
	readonly question: string;
	readonly version: string;
	readonly optionIndex: number;
	readonly optionLabel: string;
	readonly issuedAt: number;
}

export interface ConfirmTokenIdentity {
	itemId: string;
	confirm: SensitiveConfirmKind;
	question: string;
	version: string;
	optionIndex: number;
	optionLabel: string;
}

export interface DispatchEventLike {
	readonly isTrusted: boolean;
	readonly eventPhase: number;
}

/** Positive whitelist of live, unconsumed tokens — clones ({ ...token }) are never members. */
const LIVE_TOKENS = new WeakSet<ConfirmApprovalToken>();
const TOKEN_EVENTS = new WeakMap<ConfirmApprovalToken, DispatchEventLike>();

export function issueConfirmToken(
	input: ConfirmTokenIdentity & { now?: number; event: DispatchEventLike }
): ConfirmApprovalToken {
	const token: ConfirmApprovalToken = Object.freeze({
		itemId: input.itemId,
		confirm: input.confirm,
		question: input.question,
		version: input.version,
		optionIndex: input.optionIndex,
		optionLabel: input.optionLabel,
		issuedAt: input.now ?? Date.now()
	});
	if (input.event && input.event.isTrusted === true && input.event.eventPhase !== 0) {
		LIVE_TOKENS.add(token);
		TOKEN_EVENTS.set(token, input.event);
	}
	return token;
}

/** Synchronously revoke an unused token (bubble cleanup, next-task fallback, cancel, change, refresh). */
export function revokeConfirmToken(token: ConfirmApprovalToken | null | undefined): void {
	if (!token) return;
	LIVE_TOKENS.delete(token);
	TOKEN_EVENTS.delete(token);
}

/** Synchronously consume a whitelisted token once and validate event dispatch state, identity, and freshness. */
export function consumeValidConfirmToken(
	token: ConfirmApprovalToken | null | undefined,
	expected: ConfirmTokenIdentity,
	now = Date.now()
): boolean {
	if (!token || !LIVE_TOKENS.has(token)) return false;
	const boundEvent = TOKEN_EVENTS.get(token);
	LIVE_TOKENS.delete(token);
	TOKEN_EVENTS.delete(token);
	if (!boundEvent || boundEvent.isTrusted !== true || boundEvent.eventPhase === 0) {
		return false;
	}
	if (
		token.itemId !== expected.itemId ||
		token.confirm !== expected.confirm ||
		token.question !== expected.question ||
		token.version !== expected.version ||
		token.optionIndex !== expected.optionIndex ||
		token.optionLabel !== expected.optionLabel
	) {
		return false;
	}
	const age = now - token.issuedAt;
	return age >= 0 && age <= CONFIRM_TOKEN_TTL_MS;
}

export function checkConfirmAuthorization(input: {
	confirmKind: SensitiveConfirmKind | undefined;
	confirmed: boolean;
	isTyped: boolean;
	itemId: string;
	question: string;
	version: string;
	optionIndex: number | undefined;
	optionLabel: string;
	token: ConfirmApprovalToken | null | undefined;
	now?: number;
}): boolean {
	if (!input.confirmKind) return true;
	if (input.isTyped || !input.confirmed || typeof input.optionIndex !== 'number' || !input.optionLabel) {
		revokeConfirmToken(input.token);
		return false;
	}
	return consumeValidConfirmToken(
		input.token,
		{
			itemId: input.itemId,
			confirm: input.confirmKind,
			question: input.question,
			version: input.version,
			optionIndex: input.optionIndex,
			optionLabel: input.optionLabel
		},
		input.now
	);
}
