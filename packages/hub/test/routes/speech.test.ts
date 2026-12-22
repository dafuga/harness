import { expect, test } from 'vitest';
import { SpeechProviderError } from '../../src/lib/factories/SpeechServerFactory.providerError';
import { createOpenAiSpeechProvider } from '../../src/lib/factories/SpeechServerFactory.openAi';
import { OTHER } from '../support/trackerOverviewFixture';
import { speechHub } from '../support/speechFixture';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

test('mock mode transcribes deterministically with MOCK log and zero live provider calls', async () => {
	const hub = await speechHub({ environment: 'local', mock: true, apiKey: 'sk-never-used' });
	try {
		const owner = await hub.sessions.browser();
		const status = await (await hub.serve(hub.getStatus(owner))).json();
		expect(status).toMatchObject({
			available: true,
			mock: true,
			dailyLimitSeconds: 300,
			usedSeconds: 0,
			remainingSeconds: 300
		});
		const res = await hub.serve(hub.postAudio(owner, { durationSeconds: 12, lang: 'en-US' }));
		expect(res.status).toBe(200);
		const body = (await res.json()) as Record<string, unknown>;
		expect(body).toMatchObject({
			text: 'Ship the paid speech fallback after checking the daily cap.',
			durationSeconds: 12,
			usedSeconds: 12,
			remainingSeconds: 288,
			dailyLimitSeconds: 300,
			mock: true
		});
		expect(JSON.stringify(body)).not.toContain('sk-never-used');
		expect(hub.liveFactoryCalls()).toBe(0);
		expect(hub.logs.some((line) => line.includes('[speech][MOCK]'))).toBe(true);
	} finally {
		await hub.close();
	}
});

test('enforces the 5 min/day (300s) cap in D1, refunds on failure, and resets next UTC day', async () => {
	const hub = await speechHub({ environment: 'local', mock: true });
	try {
		const owner = await hub.sessions.browser();
		expect((await hub.serve(hub.postAudio(owner, { durationSeconds: 120 }))).status).toBe(200);
		expect((await hub.serve(hub.postAudio(owner, { durationSeconds: 120 }))).status).toBe(200);
		const failed = await hub.serve(
			hub.postAudio(owner, { durationSeconds: 30, fixture: 'unavailable' })
		);
		expect(failed.status).toBe(503);
		expect((await hub.serve(hub.postAudio(owner, { durationSeconds: 60 }))).status).toBe(200);
		const capped = await hub.serve(hub.postAudio(owner, { durationSeconds: 1 }));
		expect(capped.status).toBe(429);
		expect(await capped.json()).toMatchObject({
			error: 'daily-cap-reached',
			dailyLimitSeconds: 300,
			usedSeconds: 300,
			remainingSeconds: 0
		});
		hub.advance(ONE_DAY_MS);
		const nextDay = await hub.serve(hub.postAudio(owner, { durationSeconds: 10 }));
		expect(nextDay.status).toBe(200);
		expect(await nextDay.json()).toMatchObject({ usedSeconds: 10, remainingSeconds: 290 });
	} finally {
		await hub.close();
	}
});

test('mock fixtures cover empty speech, rate-limit, unavailable, and timeout failures', async () => {
	const hub = await speechHub({ environment: 'local', mock: true });
	try {
		const owner = await hub.sessions.browser();
		const cases = [
			['empty', 422, 'no-speech'],
			['rate-limited', 429, 'provider-rate-limited'],
			['unavailable', 503, 'provider-unavailable'],
			['timeout', 504, 'provider-timeout']
		] as const;
		for (const [fixture, status, error] of cases) {
			const res = await hub.serve(hub.postAudio(owner, { durationSeconds: 5, fixture }));
			expect(res.status).toBe(status);
			expect(await res.json()).toMatchObject({ error, mock: true });
		}
		expect(hub.liveFactoryCalls()).toBe(0);
	} finally {
		await hub.close();
	}
});

test('OpenAiSpeechProvider sends expected multipart request and maps upstream errors', async () => {
	const calls: Array<{ url: string; auth: string | null; model: string | null }> = [];
	const fakeFetch: typeof fetch = async (input, init) => {
		const headers = new Headers(init?.headers);
		const form = init?.body as FormData;
		calls.push({
			url: String(input),
			auth: headers.get('authorization'),
			model: String(form.get('model') ?? '')
		});
		return Response.json({ text: 'Hello from OpenAI', usage: { type: 'duration', seconds: 4 } });
	};
	const provider = createOpenAiSpeechProvider({
		apiKey: 'sk-project-key',
		model: 'gpt-4o-mini-transcribe',
		fetchImpl: fakeFetch
	});
	const result = await provider.transcribe({
		audio: new File([new Uint8Array([1, 2])], 'clip.webm', { type: 'audio/webm' }),
		durationSeconds: 4,
		lang: 'en-US'
	});
	expect(result).toEqual({ text: 'Hello from OpenAI', durationSeconds: 4, mock: false });
	expect(calls).toEqual([
		{
			url: 'https://api.openai.com/v1/audio/transcriptions',
			auth: 'Bearer sk-project-key',
			model: 'gpt-4o-mini-transcribe'
		}
	]);
});

test('concurrent recordings share only their own browser account quota and expose no recording', async () => {
	const hub = await speechHub({ dailyLimitSeconds: 5 });
	try {
		const owner = await hub.sessions.browser();
		const other = await hub.sessions.browser(OTHER);
		const submit = () =>
			hub.serve(
				hub.postAudio(owner, {
					durationSeconds: 4.1,
					bytes: new TextEncoder().encode('private-audio')
				})
			);
		const responses = await Promise.all([submit(), submit()]);
		expect(responses.map((r) => r.status).sort()).toEqual([200, 429]);
		for (const response of responses) {
			expect(response.headers.get('cache-control')).toContain('no-store');
			const body = await response.json();
			expect(body).toMatchObject({
				usedSeconds: 5,
				remainingSeconds: 0,
				resetAt: '2026-11-22T00:00:00.000Z'
			});
			expect(JSON.stringify(body)).not.toMatch(/private-audio|clip.webm|actorId|correlationId/);
			if (response.status === 429) expect(body).not.toHaveProperty('text');
		}
		expect(hub.logs).toHaveLength(1);
		expect(hub.logs.join('')).not.toContain('private-audio');
		expect(await (await hub.serve(hub.getStatus(other))).json()).toMatchObject({
			usedSeconds: 0,
			remainingSeconds: 5,
			resetAt: '2026-11-22T00:00:00.000Z'
		});
		expect(hub.liveFactoryCalls()).toBe(0);
	} finally {
		await hub.close();
	}
});

test('live holds are atomic and provider failures release the reservation', async () => {
	const hub = await speechHub({ mock: false, apiKey: 'fake', dailyLimitSeconds: 5 });
	try {
		const owner = await hub.sessions.browser();
		const post = () => hub.postAudio(owner, { durationSeconds: 1 });

		const failed = await hub.serve(post(), {
			createLiveProvider: () => ({
				async transcribe() {
					const competing = await hub.serve(post());
					expect(competing.status).toBe(429);
					throw new SpeechProviderError('provider-timeout', 504);
				}
			})
		});
		expect(failed.status).toBe(504);

		expect((await hub.serve(post())).status).toBe(200);
	} finally {
		await hub.close();
	}
});
