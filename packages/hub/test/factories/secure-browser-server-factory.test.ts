import { expect, test } from 'vitest';
import { SecureBrowserServerFactory } from '../../src/lib/factories/SecureBrowserServerFactory';

const actor = {
	id: 'owner',
	email: 'owner@example.test',
	name: 'owner',
	emailVerified: true as const
};

const ownerSession = {
	kind: 'native' as const,
	resource: 'projects',
	actor,
	idHash: 'fixture',
	parentHash: null,
	createdAt: 1,
	expiresAt: Date.now() + 60_000,
	revokedAt: null
};

test('SecureBrowserServerFactory enforces owner native access and confirms receipts', () => {
	expect(SecureBrowserServerFactory({ ...ownerSession, kind: 'browser' }, actor.id)).toBeNull();
	expect(SecureBrowserServerFactory(ownerSession, 'other-owner')).toBeNull();
	expect(SecureBrowserServerFactory(ownerSession, null)).toBeNull();

	const policy = SecureBrowserServerFactory(ownerSession, actor.id);
	expect(policy).not.toBeNull();
	expect(policy!.confirm('/v1/private-browser/viewer-grant', { status: 'approved' })).toMatchObject(
		{
			confirmed: true,
			outcome: 'matched',
			receipt: { status: 'approved' }
		}
	);
	expect(policy!.confirm('/v1/private-browser/viewer-grant', { status: 'unknown' }).confirmed).toBe(
		false
	);
	expect(policy!.confirm('/v1/private-browser/missing', { status: 'approved' }).confirmed).toBe(
		false
	);
});
