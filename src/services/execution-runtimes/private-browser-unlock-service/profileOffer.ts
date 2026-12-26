// @harness-uid u_5eoo74k57m
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { VaultSealAdapter } from '../../../adapters/accounts-access/VaultSealAdapter';
import type { PrivateBrowserPhoneOffer } from '../PrivateBrowserPhoneService.types';

/** A container clock may run slightly ahead. The phone applies its own limit too. */
const maxOfferMs = 90_000;

/** The container's reply, only when it asks for exactly this profile's key and nothing else. */
export function profileOffer(
	name: string,
	reply: object | undefined,
	now: number
): PrivateBrowserPhoneOffer | undefined {
	const checked = z.strictObject({ offer: profileScope(name) }).safeParse(reply);
	if (!checked.success) return undefined;
	const { offer } = checked.data;
	const remaining = offer.expiresAt - now;
	const genuine =
		new VaultSealAdapter().keyFingerprint(offer.runnerPublicKey) === offer.runnerFingerprint;
	return genuine && remaining > 0 && remaining <= maxOfferMs ? offer : undefined;
}

/** The phone told the person that Harness may reopen the page once more in this session. */
export function allowsReopen(name: string, offer: PrivateBrowserPhoneOffer): boolean {
	return offer.recipeDigest === recipe(name, 2);
}

function recipe(name: string, version: 1 | 2): string {
	return createHash('sha256').update(`unlock-profile/v${version}/${name}`).digest('hex');
}

function profileScope(name: string) {
	return z.strictObject({
		executor: z.literal(name),
		tabId: z.literal(name),
		origin: z.literal('https://profile.harness.invalid'),
		field: z.literal('profile-key'),
		action: z.literal('unlock-profile'),
		recipeDigest: z.enum([recipe(name, 1), recipe(name, 2)]),
		requestId: z.uuid(),
		runnerPublicKey: z.string(),
		runnerFingerprint: z.string(),
		expiresAt: z.number().int()
	});
}
