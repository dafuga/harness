// @harness-uid u_ydbpwntlfp
import { VaultExecutorKeyRepository } from '../../../repositories/accounts-access/VaultExecutorKeyRepository';
import type {
	PrivateBrowserPhoneConfig,
	PrivateBrowserPhoneOffer
} from '../../../services/execution-runtimes/PrivateBrowserPhoneService.types';

/** Signs private entry offers with the installed executor key; a missing key stops the start. */
export function createOfferSigner(
	state: string,
	origin: string
): PrivateBrowserPhoneConfig['signOffer'] {
	const sign = new VaultExecutorKeyRepository(state).signer();
	return (deviceId, offer) => sign(offerSigningInput(origin, deviceId, offer));
}

/**
 * CB-OFFER-V1: the whole reviewed offer for one broker and phone, so whatever carries it cannot
 * change the scope or swap the key the phone encrypts to. The iPhone app builds the same bytes.
 */
function offerSigningInput(
	origin: string,
	deviceId: string,
	offer: PrivateBrowserPhoneOffer
): Buffer {
	const fields = ['CB-OFFER-V1', origin, deviceId, offer.requestId, offer.executor];
	fields.push(offer.origin, offer.tabId, offer.field, (offer.fields ?? []).join(','));
	fields.push(offer.recipeDigest, offer.action, offer.runnerPublicKey);
	fields.push(offer.runnerFingerprint, String(offer.expiresAt));
	return Buffer.from(fields.join('\n'), 'ascii');
}
