import { describe, expect, test } from 'vitest';
import {
	VaultFactory,
	projectRequests
} from '../../src/lib/projects-sessions/hub-home/VaultFactory';

const now = 1_800_000_000_000;
const id = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';

describe('VaultFactory contract', () => {
	test('approve and deny return only the validated intent fields without trust flags', () => {
		const approved = VaultFactory(
			'approve',
			{ id, code: '482910', expiresAt: now + 60_000, verified: true, signature: 'spoof' },
			now
		);
		expect(approved).toEqual({ action: 'approve', id, code: '482910', expiresAt: now + 60_000 });

		const denied = VaultFactory('deny', { id, code: '000123', expiresAt: now + 1 }, now);
		expect(denied).toEqual({ action: 'deny', id, code: '000123', expiresAt: now + 1 });
	});

	test('denies expired, non-UUID, bad code, or malformed bodies', () => {
		expect(VaultFactory('approve', { id, code: '482910', expiresAt: now }, now)).toBeNull();
		expect(VaultFactory('approve', { id, code: '482910', expiresAt: now - 1 }, now)).toBeNull();
		expect(
			VaultFactory('approve', { id: 'not-a-uuid', code: '482910', expiresAt: now + 60_000 }, now)
		).toBeNull();
		expect(VaultFactory('approve', { id, code: '48291', expiresAt: now + 60_000 }, now)).toBeNull();
		expect(
			VaultFactory('approve', { id, code: 'abcdef', expiresAt: now + 60_000 }, now)
		).toBeNull();
		expect(VaultFactory('approve', null, now)).toBeNull();
		expect(VaultFactory('deny', undefined, now)).toBeNull();
	});

	test('projectRequests keeps live pending or approved rows and drops expired ones', () => {
		const rows = [
			{
				id,
				code: '482910',
				expiresAt: now + 60_000,
				node: 'claude-cloud',
				pairUntil: now + 30_000,
				status: 'pending'
			},
			{
				id: otherId,
				code: '123456',
				expiresAt: now + 60_000,
				node: 'claude-cloud',
				pairUntil: now - 10,
				status: 'approved'
			},
			{
				id: '33333333-3333-4333-8333-333333333333',
				code: '999999',
				expiresAt: now + 60_000,
				node: 'claude-cloud',
				pairUntil: now - 10,
				status: 'pending'
			},
			{
				id: '44444444-4444-4444-8444-444444444444',
				code: '888888',
				expiresAt: now - 1,
				node: 'claude-cloud',
				pairUntil: now + 30_000,
				status: 'approved'
			}
		];
		expect(projectRequests(rows, now).map((row) => row.id)).toEqual([id, otherId]);
		expect(() => projectRequests([{ bad: true }], now)).toThrow();
	});
});
