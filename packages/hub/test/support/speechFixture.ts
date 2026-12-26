import { readFileSync } from 'node:fs';
import { serveSpeech } from '../../src/routes/api/speech/speechPolicy';
import type { SpeechPolicyDeps } from '../../src/routes/api/speech/speech.types';
import { SESSION_COOKIE } from '../../src/utils/accounts-access/authCookies';
import { ORIGIN } from './authFixture';
import { sheets } from './hubHomeFixture';
import { NOW, overviewFixture } from './trackerOverviewFixture';
import type { AudioPostFields, SpeechHubOptions } from './speechFixture.types';

const migrationPath = new URL('../../db/migrations/0010-speech-usage.sql', import.meta.url);
const limitsMigrationPath = new URL(
	'../../db/migrations/0014-non-owner-limits.sql',
	import.meta.url
);

function buildAudioRequest(cookie: string | undefined, fields: AudioPostFields = {}): Request {
	const form = new FormData();
	const bytes = fields.bytes ?? new Uint8Array([1, 2, 3, 4]);
	form.set('audio', new File([bytes], 'clip.webm', { type: fields.type ?? 'audio/webm' }));
	if (fields.durationSeconds !== undefined)
		form.set('durationSeconds', String(fields.durationSeconds));
	if (fields.lang) form.set('lang', fields.lang);
	if (fields.fixture) form.set('fixture', fields.fixture);
	const headers: Record<string, string> = { origin: fields.origin ?? ORIGIN };
	if (cookie) headers.cookie = `${SESSION_COOKIE}=${cookie}`;
	return new Request(`${ORIGIN}/api/speech`, { method: 'POST', headers, body: form });
}

const makeStatusRequest = (cookie?: string, origin = ORIGIN) =>
	new Request(`${ORIGIN}/api/speech`, {
		method: 'GET',
		headers: cookie ? { cookie: `${SESSION_COOKIE}=${cookie}`, origin } : { origin }
	});

export async function speechHub(options: SpeechHubOptions = {}) {
	const migration =
		readFileSync(migrationPath, 'utf8') + '\n' + readFileSync(limitsMigrationPath, 'utf8');
	const { db, close } = await sheets(migration);
	const sessions = overviewFixture();
	let now = NOW;
	let liveFactoryCalls = 0;
	const logs: string[] = [];

	const serve = (request: Request, overrides: Partial<SpeechPolicyDeps> = {}) =>
		serveSpeech(request, {
			...sessions.homeDeps(),
			...options,
			origin: ORIGIN,
			db,
			now,
			environment: options.environment ?? 'local',
			mock: options.mock ?? true,
			log: (line: string) => logs.push(line),
			createLiveProvider: (apiKey: string, model: string, provider) => {
				liveFactoryCalls += 1;
				return {
					async transcribe() {
						return {
							durationSeconds: 5,
							text: `live:${provider}:${model}:${apiKey.length}`,
							mock: false
						};
					}
				};
			},
			...overrides
		});

	return {
		db,
		close,
		sessions,
		serve,
		getStatus: makeStatusRequest,
		postAudio: buildAudioRequest,
		logs,
		liveFactoryCalls: () => liveFactoryCalls,
		advance(ms: number) {
			now += ms;
		}
	};
}
