import { createHash } from 'node:crypto';
import type {
	CardCloudMetadata,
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

function parseHttpsUrl(raw: string): URL | null {
	try {
		const url = new URL(raw);
		return url.protocol === 'https:' && !url.username && !url.password ? url : null;
	} catch {
		return null;
	}
}

function hasForeignFrame(
	fields: readonly CardFormFieldDescriptor[],
	pageOrigin: string
): boolean {
	return fields.some((field) => field.inIframe || field.frameOrigin !== pageOrigin);
}

function fieldKeys(fields: readonly CardFormFieldDescriptor[]): string[] {
	return fields
		.map((field) => `${field.role}:${field.name.trim()}`)
		.sort((left, right) => left.localeCompare(right));
}

function recipeDigest(origin: string, pathname: string, keys: readonly string[]): string {
	const canonical = [
		'v1',
		'same-origin-top-frame',
		`${origin}${pathname}`,
		'fill-card',
		'payment-details',
		keys.join(','),
		'no-submit'
	].join('|');
	return createHash('sha256').update(canonical).digest('hex');
}

/**
 * Evaluates whether a payment page is eligible for saved-card fill.
 * Only forms belonging to the top-level HTTPS page itself are eligible; any iframe or cross-origin
 * frame is refused with "Type the card yourself".
 */
export function evaluateCardForm(snapshot: CardPageSnapshot): CardFormEvaluation {
	const url = parseHttpsUrl(snapshot.pageUrl);
	if (!url || !snapshot.pageToken.trim()) {
		return { eligible: false, reason: 'insecure-origin', message: FALLBACK_MESSAGE };
	}
	if (!snapshot.merchant?.trim() || !snapshot.amount?.trim()) {
		return { eligible: false, reason: 'missing-details', message: FALLBACK_MESSAGE };
	}
	if (hasForeignFrame(snapshot.fields, url.origin)) {
		return { eligible: false, reason: 'cross-origin-frame', message: FALLBACK_MESSAGE };
	}
	const present = new Set(snapshot.fields.map((field) => field.role));
	if (!REQUIRED_ROLES.every((role) => present.has(role))) {
		return { eligible: false, reason: 'missing-fields', message: FALLBACK_MESSAGE };
	}
	const keys = fieldKeys(snapshot.fields);
	const pin: CardFormPin = {
		origin: url.origin,
		pathname: url.pathname,
		pageToken: snapshot.pageToken.trim(),
		fieldKeys: keys,
		recipeDigest: recipeDigest(url.origin, url.pathname, keys)
	};
	return { eligible: true, pin };
}

/** Re-verifies the pinned page and top-frame fields immediately before decrypting and filling. */
export function verifyCardFormPin(
	pin: CardFormPin,
	current: CardPageSnapshot
): { ok: true } | { ok: false; reason: 'page-changed'; message: 'Type the card yourself' } {
	const evaluated = evaluateCardForm(current);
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

/**
 * Allowlists non-secret display metadata only. Full card numbers, expiry, and security codes
 * stay on the iPhone behind Face ID and must never be stored in or sent to the cloud.
 */
export function sanitizeCardCloudMetadata(input: Record<string, unknown>): CardCloudMetadata {
	const id = typeof input.id === 'string' ? input.id.trim().slice(0, 64) : '';
	const label = typeof input.label === 'string' ? input.label.trim().slice(0, 64) : 'Saved card';
	const rawLast4 = typeof input.last4 === 'string' ? input.last4.replace(/\D/g, '').slice(-4) : '';
	return {
		id,
		label: label || 'Saved card',
		last4: rawLast4.length === 4 ? rawLast4 : '••••',
		usedFirst: input.usedFirst === true
	};
}
