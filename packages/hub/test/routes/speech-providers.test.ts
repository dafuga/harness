import { expect, test } from 'vitest';
import { createOpenAiSpeechProvider } from '../../src/routes/api/speech/openAiSpeechProvider';
import { createSonioxSpeechProvider } from '../../src/routes/api/speech/sonioxSpeechProvider';
import { SpeechProviderError } from '../../src/routes/api/speech/SpeechProviderError';
import { speechHub } from '../support/speechFixture';

test('mock mode supports deterministic EN, FR, ES and mixed fixtures with zero live calls', async () => {
	const hub = await speechHub({
		environment: 'local',
		mock: true,
		sonioxApiKey: 'sx-never-used',
		groqApiKey: 'gsk-never-used'
	});
	try {
		const owner = await hub.sessions.browser();
		const status = await (await hub.serve(hub.getStatus(owner))).json();
		expect(status).toMatchObject({
			available: true,
			mock: true,
			provider: 'mock',
			languages: ['en', 'fr', 'es']
		});
		for (const [fixture, expected] of [
			['en', 'open pull requests'],
			['fr', 'tâches bloquées'],
			['es', 'siguiente paso'],
			['mixed', 'déploiement sur staging']
		] as const) {
			const res = await hub.serve(hub.postAudio(owner, { durationSeconds: 4, fixture }));
			expect(res.status).toBe(200);
			const body = (await res.json()) as Record<string, unknown>;
			expect(String(body.text)).toContain(expected);
			expect(body.provider).toBe('mock');
			expect(body.mock).toBe(true);
		}
		expect(hub.liveFactoryCalls()).toBe(0);
	} finally {
		await hub.close();
	}
});

test('selects Soniox as primary live provider and falls back to Groq then OpenAI by key priority', async () => {
	const sonioxHub = await speechHub({
		environment: 'staging',
		mock: false,
		sonioxApiKey: 'sx-live-key',
		groqApiKey: 'gsk-backup'
	});
	try {
		const owner = await sonioxHub.sessions.browser();
		const res = await sonioxHub.serve(sonioxHub.postAudio(owner, { durationSeconds: 5 }));
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			provider: 'soniox',
			model: 'stt-async-v6',
			mock: false
		});
		expect(sonioxHub.liveFactoryCalls()).toBe(1);
	} finally {
		await sonioxHub.close();
	}

	const groqHub = await speechHub({
		environment: 'staging',
		mock: false,
		groqApiKey: 'gsk-live-key',
		apiKey: 'sk-backup'
	});
	try {
		const owner = await groqHub.sessions.browser();
		const res = await groqHub.serve(groqHub.postAudio(owner, { durationSeconds: 5 }));
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			provider: 'groq',
			model: 'whisper-large-v3-turbo',
			mock: false
		});
		expect(groqHub.liveFactoryCalls()).toBe(1);
	} finally {
		await groqHub.close();
	}
});

test('SonioxSpeechProvider uploads audio, passes EN/FR/ES language_hints, polls, and returns text', async () => {
	const seen: Array<{ method: string; url: string; body?: string }> = [];
	let polls = 0;
	const fakeFetch: typeof fetch = async (input, init) => {
		const url = String(input);
		const method = init?.method ?? 'GET';
		seen.push({ method, url, body: typeof init?.body === 'string' ? init.body : undefined });
		if (url.endsWith('/v1/files')) return Response.json({ id: 'file_123' });
		if (url.endsWith('/v1/transcriptions')) return Response.json({ id: 'job_456' });
		if (url.endsWith('/v1/transcriptions/job_456')) {
			polls += 1;
			return Response.json({ status: polls >= 2 ? 'completed' : 'processing' });
		}
		if (url.endsWith('/v1/transcriptions/job_456/transcript')) {
			return Response.json({ text: '  Bonjour, check staging por favor.  ' });
		}
		return new Response('not found', { status: 404 });
	};
	const provider = createSonioxSpeechProvider({
		apiKey: 'sx-test-key',
		model: 'stt-async-v6',
		fetchImpl: fakeFetch,
		pollIntervalMs: 0
	});
	const result = await provider.transcribe({
		audio: new File([new Uint8Array([1, 2, 3])], 'clip.webm', { type: 'audio/webm' }),
		durationSeconds: 6,
		lang: 'fr-FR'
	});
	expect(result).toEqual({ text: 'Bonjour, check staging por favor.', mock: false });
	const jobBody = JSON.parse(seen[1]?.body ?? '{}') as {
		model: string;
		file_id: string;
		language_hints: string[];
	};
	expect(jobBody).toEqual({
		model: 'stt-async-v6',
		file_id: 'file_123',
		language_hints: ['fr', 'en', 'es']
	});
});

test('SonioxSpeechProvider maps upstream auth and rate-limit failures cleanly', async () => {
	const authFail = createSonioxSpeechProvider({
		apiKey: 'bad',
		model: 'stt-async-v6',
		fetchImpl: async () => new Response('unauthorized', { status: 401 })
	});
	await expect(
		authFail.transcribe({
			audio: new File([new Uint8Array([1])], 'clip.webm', { type: 'audio/webm' }),
			durationSeconds: 2
		})
	).rejects.toMatchObject({ code: 'provider-auth-failed', status: 502 });

	const groq = createOpenAiSpeechProvider({
		apiKey: 'gsk-test',
		model: 'whisper-large-v3-turbo',
		endpointUrl: 'https://api.groq.com/openai/v1/audio/transcriptions',
		fetchImpl: async () => new Response('busy', { status: 429 })
	});
	await expect(
		groq.transcribe({
			audio: new File([new Uint8Array([1])], 'clip.webm', { type: 'audio/webm' }),
			durationSeconds: 2
		})
	).rejects.toBeInstanceOf(SpeechProviderError);
});
