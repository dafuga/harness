import { expect, test } from 'vitest';
import { OTHER } from '../support/trackerOverviewFixture';
import { speechHub } from '../support/speechFixture';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

test('production guard refuses mock mode when HARNESS_ENVIRONMENT is production', async () => {
	const hub = await speechHub({ environment: 'production', mock: true, apiKey: 'sk-test-secret' });
	try {
		const owner = await hub.sessions.browser();
		const statusRes = await hub.serve(hub.getStatus(owner));
		expect(statusRes.status).toBe(500);
		expect(await statusRes.json()).toEqual({ error: 'speech-mock-forbidden' });
		const postRes = await hub.serve(hub.postAudio(owner, { durationSeconds: 5 }));
		expect(postRes.status).toBe(500);
		expect(await postRes.json()).toEqual({ error: 'speech-mock-forbidden' });
		expect(hub.liveFactoryCalls()).toBe(0);
	} finally {
		await hub.close();
	}
});

test('rejects unauthenticated, cross-origin, and invalid audio requests', async () => {
	const hub = await speechHub({ environment: 'local', mock: true });
	try {
		const owner = await hub.sessions.browser();
		expect(await (await hub.serve(hub.getStatus())).json()).toEqual({ available: false });
		expect((await hub.serve(hub.postAudio(undefined, { durationSeconds: 5 }))).status).toBe(401);
		expect(
			(await hub.serve(hub.postAudio(owner, { durationSeconds: 5, origin: 'https://evil.test' })))
				.status
		).toBe(403);
		expect(
			(await hub.serve(hub.postAudio(owner, { durationSeconds: 5, type: 'text/plain' }))).status
		).toBe(400);
		expect((await hub.serve(hub.postAudio(owner, { durationSeconds: 0 }))).status).toBe(400);
		expect((await hub.serve(hub.postAudio(owner, { durationSeconds: 121 }))).status).toBe(400);
		expect(
			(await hub.serve(hub.postAudio(owner, { durationSeconds: 5, bytes: new Uint8Array() })))
				.status
		).toBe(400);
	} finally {
		await hub.close();
	}
});

test('the total for everyone but the owner refuses a stranger and leaves the owner', async () => {
	const hub = await speechHub({ environment: 'local', mock: true, sharedDailyLimitSeconds: 100 });
	try {
		const first = await hub.sessions.browser(OTHER);
		const second = await hub.sessions.browser({ ...OTHER, id: 'synthetic-second' });
		const owner = await hub.sessions.browser();
		const say = (who: string, durationSeconds: number) =>
			hub.serve(hub.postAudio(who, { durationSeconds }));
		expect((await say(first, 90)).status).toBe(200);
		const status = await (await hub.serve(hub.getStatus(second))).json();
		expect(status).toMatchObject({ usedSeconds: 0, remainingSeconds: 10 });
		const refused = await say(second, 11);
		expect(refused.status).toBe(429);
		expect(await refused.json()).toMatchObject({
			error: 'daily-cap-reached',
			usedSeconds: 0,
			remainingSeconds: 10
		});
		// A refusal holds nothing: the last ten seconds are still there, and only once.
		expect((await say(second, 10)).status).toBe(200);
		expect((await say(second, 1)).status).toBe(429);
		const mine = await say(owner, 120);
		expect(mine.status).toBe(200);
		expect(await mine.json()).toMatchObject({ usedSeconds: 120, remainingSeconds: 180 });
		hub.advance(ONE_DAY_MS);
		expect((await say(first, 10)).status).toBe(200);
	} finally {
		await hub.close();
	}
});
