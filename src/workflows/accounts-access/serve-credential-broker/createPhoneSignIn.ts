// @harness-uid u_ydbpwntlfp
import { join } from 'node:path';
import { createRemoteJWKSet } from 'jose';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { VaultPhoneBindingRepository } from '../../../repositories/accounts-access/VaultPhoneBindingRepository';
import { PrivateBrowserPhoneBindingService } from '../../../services/execution-runtimes/PrivateBrowserPhoneBindingService';
import type { PhoneSignInHandler, PhoneSignInSetup } from '../serveCredentialBroker.types';

/** The Harness iPhone app's Google OAuth client. It is public and has no secret. */
export const harnessIphoneClientId =
	'631523920196-vo906etgulmmspreg6bfoun3jfmf8cle.apps.googleusercontent.com';
const googleKeys = 'https://www.googleapis.com/oauth2/v3/certs';

/** Trusts the private entry phone through its Google sign-in, from the executor's own record. */
export function createPhoneSignIn(setup: PhoneSignInSetup): PhoneSignInHandler {
	const { signIn, devices, origin, state, deviceId } = setup;
	const binding = new PrivateBrowserPhoneBindingService({
		origin,
		deviceId,
		clientId: harnessIphoneClientId,
		harnessPublicKey: process.env.HARNESS_BROWSER_ASSERTION_PUBLIC_KEY,
		subject: signIn.subject,
		keys: signIn.keys ?? createRemoteJWKSet(new URL(googleKeys)),
		repository: new VaultPhoneBindingRepository(join(state, 'private-phone.json'))
	});
	const held = binding.bound();
	if (held && held.id !== deviceId) {
		throw new ExpectedCliError('The bound phone does not match the private browser device.');
	}
	if (held) devices.enroll(held);
	return {
		async bind(input: unknown) {
			const bound = await binding.bind(input);
			devices.enroll(bound);
			return { deviceId: bound.id, status: 'bound' as const };
		}
	};
}
