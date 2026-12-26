import { z } from 'zod';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { VaultWireValidator } from '../../../validators/accounts-access/VaultWireValidator';
import type { VaultSealed } from '../../../validators/accounts-access/VaultWireValidator.types';
import {
	evaluateCardForm,
	verifyCardFormPin
} from '../../../utils/execution-runtimes/savedCardFormGuard';
import type {
	CardFormGuardHooks,
	CardFormPin
} from '../../../utils/execution-runtimes/savedCardFormGuard.types';
import type {
	PendingPhoneOffer,
	PrivateBrowserFieldScope,
	PrivateBrowserPhoneConfig
} from '../PrivateBrowserPhoneService.types';

export async function prepareCardOffer(
	guard: CardFormGuardHooks | undefined,
	scope: Omit<PrivateBrowserFieldScope, 'origin' | 'recipeDigest' | 'action' | 'field' | 'fields'>
): Promise<{ scope: PrivateBrowserFieldScope; pin: CardFormPin } | undefined> {
	if (!guard) return undefined;
	const evaluated = evaluateCardForm(await guard.readSnapshot(), scope.executor);
	if (!evaluated.eligible) return undefined;
	return {
		pin: evaluated.pin,
		scope: {
			...scope,
			origin: evaluated.pin.origin,
			field: 'payment-details',
			fields: ['card-number', 'expiry-month', 'expiry-year', 'security-code'],
			action: 'fill-card',
			recipeDigest: evaluated.pin.recipeDigest
		}
	};
}

export async function checkCardPin(
	guard: CardFormGuardHooks | undefined,
	cardPin: CardFormPin | undefined,
	afterFill: boolean
): Promise<void> {
	if (!cardPin) return;
	if (!guard) throw new ExpectedCliError('Card form guard unavailable.');
	const check = verifyCardFormPin(cardPin, await guard.readSnapshot());
	if (!check.ok) {
		if (afterFill) await guard.clearFields?.();
		throw new ExpectedCliError(check.message);
	}
}

export async function deliverSealedField(
	ctx: { config: PrivateBrowserPhoneConfig; wire: VaultWireValidator; now: () => number },
	{ key, offer, scope, cardPin }: PendingPhoneOffer,
	sealed: VaultSealed,
	signal: AbortSignal
): Promise<void> {
	if (ctx.now() >= offer.expiresAt) throw new ExpectedCliError('Private delivery expired.');
	await checkCardPin(ctx.config.cardFormGuard, cardPin, false);
	const plaintext = key.open(offer.requestId, sealed);
	try {
		if (scope.fields) {
			const values = z.array(z.string().min(1)).length(scope.fields.length);
			ctx.wire.json(values, plaintext, 'private fields');
		}
		await ctx.config.submitField(scope, plaintext, signal);
	} finally {
		plaintext.fill(0);
	}
	await checkCardPin(ctx.config.cardFormGuard, cardPin, true);
}
