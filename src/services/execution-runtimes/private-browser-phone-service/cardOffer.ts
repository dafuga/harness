import { createHash } from 'node:crypto';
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

const paypalCardRecipeDigest = createHash('sha256')
	.update(
		'v1|paypal-card-mb2|https://www.paypal.com/myaccount/money/cards/new|fill-card|payment-details|cc-number,cc-exp,cc-csc|MM/YY|no-submit'
	)
	.digest('hex');

function isExistingPayPalCardRoute(scope: PrivateBrowserFieldScope): boolean {
	return (
		scope.executor === 'paypal-card-mb2' &&
		scope.origin === 'https://www.paypal.com' &&
		scope.field === 'payment-details' &&
		scope.action === 'fill-card' &&
		scope.recipeDigest === paypalCardRecipeDigest
	);
}

export async function prepareCardOffer(
	guard: CardFormGuardHooks | undefined,
	scope: Omit<PrivateBrowserFieldScope, 'origin' | 'path' | 'recipeDigest' | 'action' | 'field' | 'fields'>
): Promise<{ scope: PrivateBrowserFieldScope; pin: CardFormPin } | undefined> {
	if (!guard) return undefined;
	const evaluated = evaluateCardForm(await guard.readSnapshot(), scope.executor);
	if (!evaluated.eligible) return undefined;
	return {
		pin: evaluated.pin,
		scope: {
			...scope,
			origin: evaluated.pin.origin,
			path: evaluated.pin.pathname,
			field: 'payment-details',
			fields: ['card-number', 'expiry-month', 'expiry-year', 'security-code'],
			action: 'fill-card',
			recipeDigest: evaluated.pin.recipeDigest
		}
	};
}

export async function checkCardPin(
	guard: CardFormGuardHooks | undefined,
	scope: PrivateBrowserFieldScope,
	cardPin: CardFormPin | undefined
): Promise<void> {
	if (!cardPin) {
		if (scope.action === 'fill-card' && !isExistingPayPalCardRoute(scope)) {
			throw new ExpectedCliError('Saved card fill requires a pinned form.');
		}
		return;
	}
	if (!guard) throw new ExpectedCliError('Card form guard unavailable.');
	const check = verifyCardFormPin(cardPin, await guard.readSnapshot());
	if (!check.ok) throw new ExpectedCliError(check.message);
}

export async function deliverSealedField(
	ctx: { config: PrivateBrowserPhoneConfig; wire: VaultWireValidator; now: () => number },
	{ key, offer, scope, cardPin }: PendingPhoneOffer,
	sealed: VaultSealed,
	signal: AbortSignal
): Promise<void> {
	if (ctx.now() >= offer.expiresAt) throw new ExpectedCliError('Private delivery expired.');
	await checkCardPin(ctx.config.cardFormGuard, scope, cardPin);
	const plaintext = key.open(offer.requestId, sealed);
	let filled = false;
	let completed = false;
	try {
		if (scope.fields) {
			const values = z.array(z.string().min(1)).length(scope.fields.length);
			ctx.wire.json(values, plaintext, 'private fields');
		}
		filled = true;
		await ctx.config.submitField(scope, plaintext, signal);
		await checkCardPin(ctx.config.cardFormGuard, scope, cardPin);
		completed = true;
	} finally {
		plaintext.fill(0);
		if (filled && !completed && cardPin) {
			await ctx.config.cardFormGuard?.clearFields?.().catch(() => {});
		}
	}
}
