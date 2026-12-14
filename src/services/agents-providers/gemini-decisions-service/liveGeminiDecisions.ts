// @harness-uid u_gd6f2x7n4k
import { estimateRequestInputTokens, GeminiDecisionsError } from './geminiDecisionsLedger';
import {
	GEMINI_DECISIONS_ENDPOINT,
	GEMINI_DECISIONS_MODEL,
	type DecisionAnswer,
	type DecisionInputPart,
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
	usage?: { total_input_tokens?: number; total_tokens?: number };
	usageMetadata?: { promptTokenCount?: number };
}

function normalizeInputPart(part: DecisionInputPart): unknown {
	if (typeof part === 'string') return { type: 'text', text: part };
	if ('inlineData' in part) {
		return { type: 'image', data: part.inlineData.data, mime_type: part.inlineData.mimeType };
	}
	return part;
}

function normalizeWireInput(input: GeminiDecisionsRequest['input']): unknown {
	if (typeof input === 'string') return input;
	if (Array.isArray(input))
		return input.map((part) => normalizeInputPart(part as DecisionInputPart));
	return [normalizeInputPart(input as DecisionInputPart)];
}

function normalizeWireQuestions(
	questions: GeminiDecisionsRequest['questions']
): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const [key, q] of Object.entries(questions)) {
		if (q.type === 'score' && !Array.isArray(q.criteria)) {
			out[key] = { ...q, criteria: Object.values(q.criteria) };
		} else {
			out[key] = q;
		}
	}
	return out;
}

function redactKey(text: string, apiKey: string): string {
	return apiKey ? text.split(apiKey).join('[REDACTED]') : text;
}

function extractInputTokens(payload: RawDecisionsPayload, request: GeminiDecisionsRequest): number {
	const reported =
		payload.usage?.total_input_tokens ??
		payload.usage?.total_tokens ??
		payload.usageMetadata?.promptTokenCount;
	return typeof reported === 'number' ? reported : estimateRequestInputTokens(request);
}

function parsePayload(
	raw: unknown,
	request: GeminiDecisionsRequest
): {
	answers: Record<string, DecisionAnswer>;
	inputTokens: number;
} {
	if (!raw || typeof raw !== 'object') {
		throw new GeminiDecisionsError(
			'Gemini Decisions API returned a non-object payload.',
			'MALFORMED_RESPONSE'
		);
	}
	const payload = raw as RawDecisionsPayload;
	if (!payload.answers || typeof payload.answers !== 'object') {
		throw new GeminiDecisionsError(
			'Gemini Decisions API response is missing answers.',
			'MALFORMED_RESPONSE'
		);
	}
	return { answers: payload.answers, inputTokens: extractInputTokens(payload, request) };
}

export function createLiveGeminiDecisionsTransport(
	options: LiveDecisionsOptions
): GeminiDecisionsTransport {
	if (!options.apiKey.trim()) {
		throw new GeminiDecisionsError(
			'Gemini Decisions live mode requires an AI Studio API key.',
			'MISSING_API_KEY'
		);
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
						input: normalizeWireInput(request.input),
						questions: normalizeWireQuestions(request.questions)
					}),
					signal: controller.signal
				});
				if (!response.ok) {
					const detail = redactKey((await response.text()).slice(0, 300), options.apiKey);
					throw new GeminiDecisionsError(
						`Gemini Decisions HTTP ${response.status}: ${detail}`,
						`HTTP_${response.status}`
					);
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
