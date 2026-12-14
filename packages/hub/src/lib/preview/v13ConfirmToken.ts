// Single-use, fresh confirmation approval token for sensitive NeedsYou answers (deploy / money / secret).
// Tied to current question (itemId), category (confirm), and selected optionIndex; never reusable.

export const CONFIRM_TOKEN_TTL_MS = 60_000;

export type SensitiveConfirmKind = 'deploy' | 'money' | 'secret';

export interface ConfirmApprovalToken {
	itemId: string;
	confirm: SensitiveConfirmKind;
	optionIndex: number;
	issuedAt: number;
}

export function issueConfirmToken(input: {
	itemId: string;
	confirm: SensitiveConfirmKind;
	optionIndex: number;
	now?: number;
}): ConfirmApprovalToken {
	return {
		itemId: input.itemId,
		confirm: input.confirm,
		optionIndex: input.optionIndex,
		issuedAt: input.now ?? Date.now()
	};
}

export function isValidConfirmToken(
	token: ConfirmApprovalToken | null | undefined,
	expected: { itemId: string; confirm: SensitiveConfirmKind; optionIndex: number },
	now = Date.now()
): boolean {
	if (!token) return false;
	if (token.itemId !== expected.itemId || token.confirm !== expected.confirm || token.optionIndex !== expected.optionIndex) {
		return false;
	}
	const age = now - token.issuedAt;
	return age >= 0 && age <= CONFIRM_TOKEN_TTL_MS;
}

export function checkConfirmAuthorization(input: {
	confirmKind: SensitiveConfirmKind | undefined;
	confirmed: boolean;
	isTyped: boolean;
	allowTyped: boolean;
	itemId: string;
	optionIndex: number | undefined;
	token: ConfirmApprovalToken | null | undefined;
	now?: number;
}): boolean {
	if (!input.confirmKind) return true;
	if (!input.confirmed) return false;
	if (input.isTyped) return input.allowTyped;
	if (typeof input.optionIndex !== 'number') return false;
	return isValidConfirmToken(
		input.token,
		{ itemId: input.itemId, confirm: input.confirmKind, optionIndex: input.optionIndex },
		input.now
	);
}
