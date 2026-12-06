import { readFileSync } from 'node:fs';
import { serveSpeech } from '../../src/routes/api/speech/speechPolicy';
import type { SpeechPolicyDeps } from '../../src/routes/api/speech/speech.types';
import { SESSION_COOKIE } from '../../src/utils/accounts-access/authCookies';
import { ORIGIN } from './authFixture';
import { sheets } from './hubHomeFixture';
import { NOW, overviewFixture } from './trackerOverviewFixture';

const migrationPath = new URL('../../db/migrations/0010-speech-usage.sql', import.meta.url);

export interface SpeechHubOptions {
	environment?: 'local' | 'staging' | 'production';
	mock?: boolean;
	apiKey?: string;
	dailyLimitSeconds?: number;
}

export async function speechHub(options: SpeechHubOptions = {}) {
	const migration = readFileSync(migrationPath, 'utf8');
	const { db, close } = await sheets(migration);
	const sessions = overviewFixture();
	let now = NOW;
	let liveFactoryCalls = 0;
	const logs: string[] = [];

	const serve = (request: Request, overrides: Partial<SpeechPolicyDeps> = {}) =>
		serveSpeech(request, {
			...sessions.homeDeps(),
			origin: ORIGIN,
			db,
			now,
			environment: options.environment ?? 'local',
			mock: options.mock ?? true,
			apiKey: options.apiKey,
			dailyLimitSeconds: options.dailyLimitSeconds,
			log: (line: string) => logs.push(line),
			createLiveProvider: (apiKey: string, model: string) => {
				liveFactoryCalls += 1;
				return {
					async transcribe() {
						return { text: `live:${model}:${apiKey.length}`, mock: false };
					}
				};
			},
			...overrides
		});

	const getStatus = (cookie?: string, origin = ORIGIN) =>
		new Request(`${ORIGIN}/api/speech`, {
			method: 'GET',
			headers: cookie ? { cookie: `${SESSION_COOKIE}=${cookie}`, origin } : { origin }
		});

	const postAudio = (
		cookie: string | undefined,
		fields: {
			bytes?: Uint8Array;
			type?: string;
			durationSeconds?: number | string;
			lang?: string;
			fixture?: string;
			origin?: string;
		} = {}
	) => {
		const form = new FormData();
		const bytes = fields.bytes ?? new Uint8Array([1, 2, 3, 4]);
		const audio = new File([bytes], 'clip.webm', { type: fields.type ?? 'audio/webm' });
		form.set('audio', audio);
		if (fields.durationSeconds !== undefined)
			form.set('durationSeconds', String(fields.durationSeconds));
		if (fields.lang) form.set('lang', fields.lang);
		if (fields.fixture) form.set('fixture', fields.fixture);
		const headers: Record<string, string> = { origin: fields.origin ?? ORIGIN };
		if (cookie) headers.cookie = `${SESSION_COOKIE}=${cookie}`;
		return new Request(`${ORIGIN}/api/speech`, { method: 'POST', headers, body: form });
	};

	return {
		db,
		close,
		sessions,
		serve,
		getStatus,
		postAudio,
		logs,
		liveFactoryCalls: () => liveFactoryCalls,
		advance(ms: number) {
			now += ms;
		}
	};
}
