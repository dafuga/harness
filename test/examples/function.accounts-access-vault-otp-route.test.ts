import { test } from 'vitest';
import type { VaultOtpChannel } from '../../src/utils/accounts-access/vaultRecipe.types';
import { vaultOtpRoute } from '../../src/utils/accounts-access/vaultOtpRoute';
import type { VaultOtpChallenge } from '../../src/utils/accounts-access/vaultOtpRoute.types';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'function.accounts-access-vault-otp-route';
const symbol = 'vaultOtpRoute';

test('TOTP expires at the end of its step', () => {
	const input = {
		channels: ['totp'] satisfies VaultOtpChannel[],
		challenge: { kind: 'totp', issuedAt: 45000 } satisfies VaultOtpChallenge
	};
	const output = vaultOtpRoute(input.channels, input.challenge);

	expect(output).toEqual({ route: 'phone-totp', sealed: true, expiresAt: 60000 });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'totp-expires-at-the-end-of-its-step',
			evidence: 'examples-cases',
			file: 'totp-expires-at-the-end-of-its-step.json'
		},
		[{ name: 'TOTP challenge issued at 45000ms', input, output }]
	);
});

test('SMS is entered on the phone with autofill', () => {
	const smsInput = {
		channels: ['sms', 'email'] satisfies VaultOtpChannel[],
		challenge: { kind: 'sms', issuedAt: 1000 } satisfies VaultOtpChallenge
	};
	const smsOutput = vaultOtpRoute(smsInput.channels, smsInput.challenge);
	expect(smsOutput).toEqual({
		route: 'phone-entry',
		source: 'sms',
		sealed: true,
		autofill: true,
		acceptsLink: false,
		attempts: 3,
		expiresAt: 301000
	});

	const emailInput = {
		channels: ['sms', 'email'] satisfies VaultOtpChannel[],
		challenge: { kind: 'email', issuedAt: 1000 } satisfies VaultOtpChallenge
	};
	const emailOutput = vaultOtpRoute(emailInput.channels, emailInput.challenge);
	expect(emailOutput).toEqual({
		route: 'phone-entry',
		source: 'email',
		sealed: true,
		autofill: false,
		acceptsLink: true,
		attempts: 3,
		expiresAt: 301000
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'sms-is-entered-on-the-phone-with-autofill',
			evidence: 'examples-cases',
			file: 'sms-is-entered-on-the-phone-with-autofill.json'
		},
		[
			{ name: 'SMS challenge enables phone autofill', input: smsInput, output: smsOutput },
			{
				name: 'Email challenge accepts a link without autofill',
				input: emailInput,
				output: emailOutput
			}
		]
	);
});

test('Push asks for device confirmation', () => {
	const input = {
		channels: ['push'] satisfies VaultOtpChannel[],
		challenge: { kind: 'push', issuedAt: 1000 } satisfies VaultOtpChallenge
	};
	const output = vaultOtpRoute(input.channels, input.challenge);

	expect(output).toEqual({
		route: 'device-confirm',
		kind: 'push',
		sealed: false,
		expiresAt: 301000
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'push-asks-for-device-confirmation',
			evidence: 'examples-cases',
			file: 'push-asks-for-device-confirmation.json'
		},
		[{ name: 'Push challenge issued at 1000ms', input, output }]
	);
});

test('Stops on a channel the recipe does not allow', () => {
	const input = {
		channels: ['totp'] satisfies VaultOtpChannel[],
		challenge: { kind: 'sms', issuedAt: 1000 } satisfies VaultOtpChallenge
	};
	const output = vaultOtpRoute(input.channels, input.challenge);

	expect(output).toEqual({ route: 'stop', reason: 'The recipe does not allow a sms challenge.' });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'stops-on-a-channel-the-recipe-does-not-allow',
			evidence: 'examples-cases',
			file: 'stops-on-a-channel-the-recipe-does-not-allow.json'
		},
		[{ name: 'SMS challenge is absent from the recipe channels', input, output }]
	);
});
