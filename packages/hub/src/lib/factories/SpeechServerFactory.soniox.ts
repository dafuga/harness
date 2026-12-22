import { SpeechProviderError } from './SpeechServerFactory.providerError';
import type { SonioxSpeechOptions } from './SpeechServerFactory.soniox.types';
import type {
	SpeechTranscribeInput,
	SpeechTranscribeResult,
	SpeechTranscriptionProvider
} from './SpeechServerFactory.types';

const SONIOX_BASE_URL = 'https://api.soniox.com/v1';
const DEFAULT_LANGUAGE_HINTS = ['en', 'fr', 'es'] as const;
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_POLL_MS = 250;
const DEFAULT_MAX_POLLS = 40;

function mapStatusError(status: number): SpeechProviderError {
	if (status === 401 || status === 403) return new SpeechProviderError('provider-auth-failed', 502);
	if (status === 429) return new SpeechProviderError('provider-rate-limited', 429);
	if (status === 408 || status === 504) return new SpeechProviderError('provider-timeout', 504);
	return new SpeechProviderError('provider-unavailable', 503);
}

async function sonioxFetch(
	fetchImpl: typeof fetch,
	url: string,
	init: RequestInit,
	timeoutMs: number
): Promise<Response> {
	let response: Response;
	try {
		response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
	} catch (cause) {
		const isTimeout = cause instanceof Error && cause.name === 'TimeoutError';
		throw new SpeechProviderError(
			isTimeout ? 'provider-timeout' : 'provider-unavailable',
			isTimeout ? 504 : 503
		);
	}
	if (!response.ok) throw mapStatusError(response.status);
	return response;
}

function buildHints(lang: string | undefined, defaults: readonly string[]): string[] {
	const primary = lang?.split('-')[0]?.trim().toLowerCase();
	if (primary && /^[a-z]{2,3}$/.test(primary)) {
		return [primary, ...defaults.filter((code) => code !== primary)];
	}
	return [...defaults];
}

async function pollTranscript(
	fetchImpl: typeof fetch,
	headers: Record<string, string>,
	id: string,
	options: { timeoutMs: number; pollMs: number; maxPolls: number }
): Promise<SpeechTranscribeResult> {
	for (let attempt = 0; attempt < options.maxPolls; attempt++) {
		const statusRes = await sonioxFetch(
			fetchImpl,
			`${SONIOX_BASE_URL}/transcriptions/${encodeURIComponent(id)}`,
			{ method: 'GET', headers },
			options.timeoutMs
		);
		const job = (await statusRes.json()) as { status?: string; audio_duration_ms?: unknown };
		if (job.status === 'completed') {
			const textRes = await sonioxFetch(
				fetchImpl,
				`${SONIOX_BASE_URL}/transcriptions/${encodeURIComponent(id)}/transcript`,
				{ method: 'GET', headers },
				options.timeoutMs
			);
			const payload = (await textRes.json()) as { text?: unknown };
			const text = typeof payload.text === 'string' ? payload.text.trim() : '';
			if (!text) throw new SpeechProviderError('no-speech', 422);
			const ms = job.audio_duration_ms;
			return { text, mock: false, durationSeconds: typeof ms === 'number' ? ms / 1000 : undefined };
		}
		if (job.status === 'error') throw new SpeechProviderError('provider-unavailable', 503);
		if (options.pollMs > 0) await new Promise((resolve) => setTimeout(resolve, options.pollMs));
	}
	throw new SpeechProviderError('provider-timeout', 504);
}

/** Soniox async REST adapter (`stt-async-v6`, $0.10/hr) with native EN/FR/ES code-switching. */
export function createSonioxSpeechProvider(
	options: SonioxSpeechOptions
): SpeechTranscriptionProvider {
	const fetchImpl = options.fetchImpl ?? fetch;
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const pollMs = options.pollIntervalMs ?? DEFAULT_POLL_MS;
	const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
	const defaults = options.languageHints ?? DEFAULT_LANGUAGE_HINTS;
	const auth = { authorization: `Bearer ${options.apiKey}` };

	return {
		async transcribe(input: SpeechTranscribeInput): Promise<SpeechTranscribeResult> {
			const upload = new FormData();
			upload.set('file', input.audio, input.audio.name || 'clip.webm');
			const fileRes = await sonioxFetch(
				fetchImpl,
				`${SONIOX_BASE_URL}/files`,
				{ method: 'POST', headers: auth, body: upload },
				timeoutMs
			);
			const fileData = (await fileRes.json()) as { id?: string };
			if (!fileData.id) throw new SpeechProviderError('provider-unavailable', 503);
			const jobRes = await sonioxFetch(
				fetchImpl,
				`${SONIOX_BASE_URL}/transcriptions`,
				{
					method: 'POST',
					headers: { ...auth, 'content-type': 'application/json' },
					body: JSON.stringify({
						model: options.model,
						file_id: fileData.id,
						language_hints: buildHints(input.lang, defaults)
					})
				},
				timeoutMs
			);
			const jobData = (await jobRes.json()) as { id?: string };
			if (!jobData.id) throw new SpeechProviderError('provider-unavailable', 503);
			return await pollTranscript(fetchImpl, auth, jobData.id, {
				timeoutMs,
				pollMs,
				maxPolls
			});
		}
	};
}
