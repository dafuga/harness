import { expect, test } from 'vitest';
import { VaultManagementValidator } from '../../../src/validators/accounts-access/VaultManagementValidator';

const validator = new VaultManagementValidator();

test('device projections exclude broker-only push and key fields', () => {
	const device = {
		name: 'fixture-phone',
		lastPollAt: 1_000,
		lastPollStatus: 200,
		pushEnabled: true,
		faceIdKeyEnrolled: true,
		pendingRequestsSeen: 2
	};
	expect(
		validator.response('devices', {
			computers: [],
			approvers: [{ ...device, pushToken: 'private-fixture', signingKey: 'private-fixture' }]
		})
	).toEqual({ computers: [], approvers: [device] });
});

test('malformed public fields fail with a fixed message', () => {
	expect(() =>
		validator.response('cancel', { requestId: 'invalid-fixture', status: 'canceled' })
	).toThrow('The Vault broker returned an invalid management response.');
});
