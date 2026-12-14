// Single-use, fresh confirmation approval token for sensitive NeedsYou answers (deploy / money / secret).
// Bound to full ask + option identity (itemId, confirm, question, version/since, optionIndex, optionLabel).
// Enforces true synchronous single-use consumption via private WeakSet; never permits typed bypass.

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

const CONSUMED_TOKENS = new WeakSet<ConfirmApprovalToken>();

export function issueConfirmToken(input: ConfirmTokenIdentity & { now?: number }): ConfirmApprovalToken {
	return Object.freeze({
		itemId: input.itemId,
		confirm: input.confirm,
		question: input.question,
		version: input.version,
		optionIndex: input.optionIndex,
		optionLabel: input.optionLabel,
		issuedAt: input.now ?? Date.now()
	});
}

/** Synchronously revoke an unused token (e.g. at end of confirm dispatch, cancel, change, or refresh). */
export function revokeConfirmToken(token: ConfirmApprovalToken | null | undefined): void {
	if (token) CONSUMED_TOKENS.add(token);
}

/** Synchronously consume a token once and validate full ask + option identity and freshness. */
export function consumeValidConfirmToken(
	token: ConfirmApprovalToken | null | undefined,
	expected: ConfirmTokenIdentity,
	now = Date.now()
): boolean {
	if (!token || CONSUMED_TOKENS.has(token)) return false;
	CONSUMED_TOKENS.add(token);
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
