import { expect, test } from 'vitest';
import { SpeechProviderError } from '../../src/routes/api/speech/SpeechProviderError';
import { OTHER, OWNER } from '../support/trackerOverviewFixture';
import { speechHub } from '../support/speechFixture';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const THIRD = {
	id: 'google:stranger-3',
	email: 'stranger3@example.test',
	name: 'Stranger Three',
	emailVerified: true as const
};

test('non-owners share one daily total pool with a clear no-charge message while owner is unaffected', async () => {
	const hub = await speechHub({
		environment: 'local',
		mock: true,
		ownerId: OWNER.id,
		dailyLimitSeconds: 300,
		nonOwnerDailyLimitSeconds: 20
	});
	try {
		const ownerCookie = await hub.sessions.browser(OWNER);
		const strangerOne = await hub.sessions.browser(OTHER);
		const strangerTwo = await hub.sessions.browser(THIRD);

		// Stranger 1 uses 12s of the 20s shared non-owner pool.
		const first = await hub.serve(hub.postAudio(strangerOne, { durationSeconds: 12 }));
		expect(first.status).toBe(200);

		// Stranger 2 uses the remaining 8s of the shared non-owner pool.
		const second = await hub.serve(hub.postAudio(strangerTwo, { durationSeconds: 8 }));
		expect(second.status).toBe(200);

		// Stranger 1's own daily cap still has 288s left, but the shared non-owner pool is full.
		const status = (await (await hub.serve(hub.getStatus(strangerOne))).json()) as Record<
			string,
			unknown
		>;
		expect(status).toMatchObject({
			available: true,
			remainingSeconds: 0,
			sharedDailyLimitSeconds: 20,
			sharedUsedSeconds: 20,
			sharedRemainingSeconds: 0,
			sharedLimitReached: true
		});

		const refused = await hub.serve(hub.postAudio(strangerOne, { durationSeconds: 5 }));
		expect(refused.status).toBe(429);
		const refusedBody = (await refused.json()) as Record<string, unknown>;
		expect(refusedBody).toMatchObject({
			error: 'shared-limit-reached',
			sharedDailyLimitSeconds: 20,
			sharedUsedSeconds: 20,
			sharedRemainingSeconds: 0
		});
		expect(String(refusedBody.message)).toContain('No charge was made');
		expect(hub.liveFactoryCalls()).toBe(0);

		// Owner never draws from or gets blocked by the non-owner pool.
		const ownerStatus = (await (await hub.serve(hub.getStatus(ownerCookie))).json()) as Record<
			string,
			unknown
		>;
		expect(ownerStatus).toMatchObject({ available: true, remainingSeconds: 300 });
		expect(ownerStatus).not.toHaveProperty('sharedLimitReached');
		const ownerRes = await hub.serve(hub.postAudio(ownerCookie, { durationSeconds: 30 }));
		expect(ownerRes.status).toBe(200);

		// Next UTC day resets the non-owner pool.
		hub.advance(ONE_DAY_MS);
		const nextDay = await hub.serve(hub.postAudio(strangerOne, { durationSeconds: 10 }));
		expect(nextDay.status).toBe(200);
	} finally {
		await hub.close();
	}
});

test('provider failure refunds both actor and non-owner pool holds with zero charge on refusal', async () => {
	const hub = await speechHub({
		environment: 'local',
		mock: false,
		apiKey: 'fake',
		ownerId: OWNER.id,
		dailyLimitSeconds: 300,
		nonOwnerDailyLimitSeconds: 10
	});
	try {
		const stranger = await hub.sessions.browser(OTHER);
		const failed = await hub.serve(hub.postAudio(stranger, { durationSeconds: 5 }), {
			createLiveProvider: () => ({
				async transcribe() {
					throw new SpeechProviderError('provider-unavailable', 503);
				}
			})
		});
		expect(failed.status).toBe(503);

		// Full 10s non-owner pool is still available after refund.
		const status = (await (await hub.serve(hub.getStatus(stranger))).json()) as Record<
			string,
			unknown
		>;
		expect(status).toMatchObject({
			usedSeconds: 0,
			sharedUsedSeconds: 0,
			sharedRemainingSeconds: 10
		});
	} finally {
		await hub.close();
	}
});
