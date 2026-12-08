// @harness-uid u_gd6f2x7n4k
import { estimateRequestInputTokens, GeminiDecisionsError } from './geminiDecisionsLedger';
import {
	GEMINI_DECISIONS_ENDPOINT,
	GEMINI_DECISIONS_MODEL,
	type DecisionAnswer,
	type GeminiDecisionsRequest,
	type GeminiDecisionsTransport
} from './geminiDecisions.types';

const DEFAULT_TIMEOUT_MS = 30_000;

interface LiveDecisionsOptions {
	apiKey: string;
	timeoutMs?: number;
	fetchFn?: typeof fetch;
}

interface RawDecisionsPayload {
	answers?: Record<string, DecisionAnswer>;
	usageMetadata?: { promptTokenCount?: number };
}

function redactKey(text: string, apiKey: string): string {
	return apiKey ? text.split(apiKey).join('[REDACTED]') : text;
}

function parsePayload(raw: unknown, request: GeminiDecisionsRequest): {
	answers: Record<string, DecisionAnswer>;
	inputTokens: number;
} {
	if (!raw || typeof raw !== 'object') {
		throw new GeminiDecisionsError('Gemini Decisions API returned a non-object payload.', 'MALFORMED_RESPONSE');
	}
	const payload = raw as RawDecisionsPayload;
	if (!payload.answers || typeof payload.answers !== 'object') {
		throw new GeminiDecisionsError('Gemini Decisions API response is missing answers.', 'MALFORMED_RESPONSE');
	}
	const inputTokens =
		typeof payload.usageMetadata?.promptTokenCount === 'number'
			? payload.usageMetadata.promptTokenCount
			: estimateRequestInputTokens(request);
	return { answers: payload.answers, inputTokens };
}

export function createLiveGeminiDecisionsTransport(
	options: LiveDecisionsOptions
): GeminiDecisionsTransport {
	if (!options.apiKey.trim()) {
		throw new GeminiDecisionsError('Gemini Decisions live mode requires an AI Studio API key.', 'MISSING_API_KEY');
	}
	const fetchImpl = options.fetchFn ?? fetch;
	const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	return {
		kind: 'live',
		async decide(request: GeminiDecisionsRequest) {
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), timeoutMs);
			try {
				const response = await fetchImpl(GEMINI_DECISIONS_ENDPOINT, {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						'x-goog-api-key': options.apiKey
					},
					body: JSON.stringify({
						model: request.model ?? GEMINI_DECISIONS_MODEL,
						input: request.input,
						questions: request.questions
					}),
					signal: controller.signal
				});
				if (!response.ok) {
					const detail = redactKey((await response.text()).slice(0, 300), options.apiKey);
					throw new GeminiDecisionsError(`Gemini Decisions HTTP ${response.status}: ${detail}`, `HTTP_${response.status}`);
				}
				return parsePayload(await response.json(), request);
			} catch (error) {
				if (error instanceof GeminiDecisionsError) throw error;
				const message = error instanceof Error ? error.message : String(error);
				throw new GeminiDecisionsError(redactKey(message, options.apiKey), 'NETWORK_ERROR');
			} finally {
				clearTimeout(timer);
			}
		}
	};
}
