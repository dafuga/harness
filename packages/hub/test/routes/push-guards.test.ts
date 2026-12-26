import { expect, test } from 'vitest';
import { hubSenderAuthorization } from '../../../../src/services/projects-sessions/tracker-web-push-service/webPushTokens';
import { webPushBrowser } from '../../../../test/support/webPushBrowser';
import { servePush } from '../../src/lib/factories/NotificationsServerFactory';
import { servePush as legacyPolicy } from '../../src/routes/api/push/pushPolicy';
import {
	listSubscriptions,
	recordDelivery,
	saveSubscription
} from '../../src/routes/api/push/pushStore';
import { ORIGIN } from '../support/authFixture';
import { mac, pushHub } from '../support/pushFixture';
import { NOW, OTHER } from '../support/trackerOverviewFixture';

test('signed reports affect only the configured owner and cannot restore a removed device', async () => {
	expect(legacyPolicy).toBe(servePush);
	const hub = await pushHub();
	try {
		const owner = await hub.sessions.browser();
		const { target } = webPushBrowser(mac);
		const other = { db: hub.db, actor: OTHER.id };
		await saveSubscription(other, target, NOW);
		await hub.serve(hub.browser('POST', '/subscription', owner, { body: target }));
		const report = (at: number, delivered: string[], gone: string[]) =>
			hub.serve(hub.sender(hubSenderAuthorization(hub.config, at), 'POST', { delivered, gone }));
		expect((await report(NOW - 600_000, [], [mac])).status).toBe(401);
		expect(await (await hub.serve(hub.browser('GET', '', owner))).json()).toMatchObject({
			browsers: [{ deliveredAt: null }]
		});
		const store = { db: hub.db, actor: hub.sessions.owner };
		const repeated = { delivered: [mac, mac], gone: [] };
		expect(await recordDelivery(store, repeated, NOW)).toBe(1);
		expect(await recordDelivery(store, repeated, NOW)).toBe(0);
		expect(await recordDelivery(store, repeated, NOW - 1)).toBe(0);
		expect(await listSubscriptions(store)).toMatchObject([{ delivered_at: NOW }]);
		expect((await report(NOW, [mac], [mac, mac])).status).toBe(200);
		const view = await hub.serve(hub.sender(hubSenderAuthorization(hub.config, NOW)));
		expect(await view.json()).toMatchObject({ subscriptions: [] });
		expect(await listSubscriptions(other)).toMatchObject([{ delivered_at: null }]);
	} finally {
		await hub.close();
	}
});

function permissiveSessions(ownerId: string) {
	return {
		resolve: async () => ({
			idHash: 'synthetic-hash',
			parentHash: null,
			kind: 'browser' as const,
			actor: {
				id: ownerId,
				email: 'owner@example.test',
				emailVerified: true as const,
				name: 'Owner',
				role: 'owner' as const
			},
			resource: 'projects',
			createdAt: NOW,
			expiresAt: NOW + 60_000,
			revokedAt: null
		})
	};
}

test('enforces same-origin, security headers, and uncompressed sender keys', async () => {
	const hub = await pushHub();
	try {
		const ownerId = hub.sessions.owner;
		if (!ownerId) throw new Error('expected owner actor id');
		const owner = await hub.sessions.browser();
		const { target } = webPushBrowser(mac);
		const settings = (id: string) =>
			servePush(hub.browser('GET', '', owner), {
				ownerId: id,
				publicKey: hub.keys.publicKey,
				origin: ORIGIN,
				sessions: permissiveSessions(id),
				db: hub.db,
				now: NOW
			});
		expect(await (await settings(ownerId)).json()).toMatchObject({ available: true });
		expect(await (await settings('   ')).json()).toEqual({ available: false });
		const crossOrigin = await servePush(
			hub.browser('POST', '/subscription', owner, {
				body: target,
				origin: 'https://attacker.test'
			}),
			{
				ownerId,
				publicKey: hub.keys.publicKey,
				origin: ORIGIN,
				sessions: permissiveSessions(ownerId),
				db: hub.db,
				now: NOW
			}
		);
		expect(crossOrigin.status).toBe(404);
		expect(crossOrigin.headers.get('x-content-type-options')).toBe('nosniff');

		const oversized = await hub.serve(
			hub.browser('POST', '/subscription', owner, {
				body: { ...target, pad: 'x'.repeat(5000) }
			})
		);
		expect(oversized.status).toBe(413);
		expect(oversized.headers.get('cache-control')).toBe('private, no-store');
		expect(oversized.headers.get('x-content-type-options')).toBe('nosniff');

		const shortKey = Buffer.alloc(32, 4).toString('base64url');
		const rejected = await hub.serve(hub.sender(hubSenderAuthorization(hub.config, NOW)), shortKey);
		expect(rejected.status).toBe(401);
	} finally {
		await hub.close();
	}
});

test('re-subscribing an older device refreshes it before pruning past the limit', async () => {
	const hub = await pushHub();
	try {
		const owner = await hub.sessions.browser();
		const { target } = webPushBrowser(mac);
		const first = { ...target, endpoint: `${mac}-0` };
		const second = { ...target, endpoint: `${mac}-1` };
		for (let index = 0; index < 20; index++) {
			hub.advance(1);
			await hub.serve(
				hub.browser('POST', '/subscription', owner, {
					body: { ...target, endpoint: `${mac}-${index}` }
				})
			);
		}
		hub.advance(1);
		await hub.serve(hub.browser('POST', '/subscription', owner, { body: first }));
		hub.advance(1);
		await hub.serve(
			hub.browser('POST', '/subscription', owner, {
				body: { ...target, endpoint: `${mac}-20` }
			})
		);
		const ownerId = hub.sessions.owner;
		if (!ownerId) throw new Error('expected owner actor id');
		const stored = await listSubscriptions({ db: hub.db, actor: ownerId });
		const endpoints = stored.map((row) => row.endpoint);
		expect(endpoints).toHaveLength(20);
		expect(endpoints).toContain(first.endpoint);
		expect(endpoints).not.toContain(second.endpoint);
	} finally {
		await hub.close();
	}
});
