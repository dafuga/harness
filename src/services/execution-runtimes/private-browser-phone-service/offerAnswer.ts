// @harness-uid u_xwkimz47da
import { z } from 'zod';
import {
	binary,
	vaultMaxPlaintext,
	vaultSealed,
	type VaultWireValidator
} from '../../../validators/accounts-access/VaultWireValidator';
import type {
	VaultProof,
	VaultSealed
} from '../../../validators/accounts-access/VaultWireValidator.types';
import type { PrivateBrowserPhoneOffer } from '../PrivateBrowserPhoneService.types';

const identifier = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u);
const digest = z.string().regex(/^[a-f0-9]{64}$/u);
/** What the reviewed offer names, on both sides. */
export const fieldScope = {
	executor: identifier,
	origin: z
		.string()
		.max(255)
		.refine(
			(value) =>
				value.startsWith('https://') && URL.canParse(value) && new URL(value).origin === value
		),
	path: z
		.string()
		.max(512)
		.refine(
			(value) =>
				value.startsWith('/') &&
				!value.includes('?') &&
				!value.includes('#') &&
				!/\s/u.test(value)
		)
		.optional(),
	tabId: identifier,
	field: identifier,
	fields: z
		.array(identifier)
		.min(2)
		.max(8)
		.refine((names) => new Set(names).size === names.length)
		.optional(),
	recipeDigest: digest,
	action: identifier
};
const submission = z.strictObject({
	...fieldScope,
	requestId: z.uuid(),
	runnerFingerprint: digest,
	expiresAt: z.number().int(),
	sealed: vaultSealed.extend({ ciphertext: binary(17, vaultMaxPlaintext + 16) })
});

/** The sealed entry, when the approval is for the whole reviewed offer. Throws on other shapes. */
export function approvedSeal(
	wire: VaultWireValidator,
	offer: PrivateBrowserPhoneOffer,
	{ payload }: Pick<VaultProof, 'payload'>
): VaultSealed | undefined {
	const signed = wire.json(submission, Buffer.from(payload, 'base64url'), 'delivery');
	const { sealed, ...scope } = signed;
	return matchesOffer(offer, scope) ? sealed : undefined;
}

/** True when an approval repeats the whole reviewed offer. */
function matchesOffer(
	{ runnerPublicKey: _key, fields, ...expected }: PrivateBrowserPhoneOffer,
	actual: Omit<PrivateBrowserPhoneOffer, 'runnerPublicKey'>
): boolean {
	return (
		JSON.stringify(fields) === JSON.stringify(actual.fields) &&
		Object.entries(expected).every(
			([field, value]) => actual[field as keyof typeof expected] === value
		)
	);
}

/** True when the phone refused exactly this request. The caller has checked its signature. */
export function refusesOffer({ payload }: Pick<VaultProof, 'payload'>, requestId: string): boolean {
	try {
		const answer = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as unknown;
		const { decision, requestId: refused } = (answer ?? {}) as Record<string, unknown>;
		return decision === 'deny' && refused === requestId;
	} catch {
		return false;
	}
}
