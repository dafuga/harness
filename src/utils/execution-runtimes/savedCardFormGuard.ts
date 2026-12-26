import { createHash } from 'node:crypto';
import type {
	CardFieldRole,
	CardFormEvaluation,
	CardFormFieldDescriptor,
	CardFormPin,
	CardPageSnapshot
} from './savedCardFormGuard.types';

const REQUIRED_ROLES: readonly CardFieldRole[] = [
	'card-number',
	'expiry-month',
	'expiry-year',
	'security-code'
];
const FALLBACK_MESSAGE = 'Type the card yourself' as const;

function parseOriginAndPath(raw: string): { origin: string; pathname: string; address: string } | null {
	try {
		const url = new URL(raw);
		if (url.protocol !== 'https:' || url.username || url.password) return null;
		const pathname = url.pathname || '/';
		// Strip query and fragment completely: never carried on screen, in logs, or in the digest.
		return { origin: url.origin, pathname, address: `${url.origin}${pathname}` };
	} catch {
		return null;
	}
}

function hasForeignFrame(fields: readonly CardFormFieldDescriptor[], pageOrigin: string): boolean {
	return fields.some((field) => field.inIframe || field.frameOrigin !== pageOrigin);
}

/** Computes the exact canonical digest the iPhone computes from pinned executor, origin+path, and fields. */
export function savedCardRecipeDigest(executor: string, origin: string, pathname: string): string {
	const canonical = [
		'v1',
		executor,
		`${origin}${pathname}`,
		'fill-card',
		'payment-details',
		REQUIRED_ROLES.join(','),
		'no-submit'
	].join('|');
	return createHash('sha256').update(canonical).digest('hex');
}

/**
 * Evaluates whether a payment page is eligible for saved-card fill.
 * Only forms belonging to the top-level HTTPS page itself are eligible; any iframe or cross-origin
 * frame is refused with "Type the card yourself". Merchant and amount are never used to decide.
 */
export function evaluateCardForm(snapshot: CardPageSnapshot, executor: string): CardFormEvaluation {
	const parsed = parseOriginAndPath(snapshot.pageUrl);
	const token = snapshot.pageToken.trim();
	const exec = executor.trim();
	if (!parsed || !token || !exec) {
		return { eligible: false, reason: 'insecure-origin', message: FALLBACK_MESSAGE };
	}
	if (hasForeignFrame(snapshot.fields, parsed.origin)) {
		return { eligible: false, reason: 'cross-origin-frame', message: FALLBACK_MESSAGE };
	}
	const present = new Set(snapshot.fields.map((field) => field.role));
	if (!REQUIRED_ROLES.every((role) => present.has(role))) {
		return { eligible: false, reason: 'missing-fields', message: FALLBACK_MESSAGE };
	}
	const pin: CardFormPin = {
		origin: parsed.origin,
		pathname: parsed.pathname,
		address: parsed.address,
		pageToken: token,
		executor: exec,
		recipeDigest: savedCardRecipeDigest(exec, parsed.origin, parsed.pathname)
	};
	return { eligible: true, pin };
}

/** Re-verifies the pinned page, address (origin+path), frame, and fields before and after filling. */
export function verifyCardFormPin(
	pin: CardFormPin,
	current: CardPageSnapshot
): { ok: true } | { ok: false; reason: 'page-changed'; message: 'Type the card yourself' } {
	const evaluated = evaluateCardForm(current, pin.executor);
	if (!evaluated.eligible) {
		return { ok: false, reason: 'page-changed', message: FALLBACK_MESSAGE };
	}
	const next = evaluated.pin;
	const same =
		next.origin === pin.origin &&
		next.pathname === pin.pathname &&
		next.pageToken === pin.pageToken &&
		next.recipeDigest === pin.recipeDigest;
	return same ? { ok: true } : { ok: false, reason: 'page-changed', message: FALLBACK_MESSAGE };
}
