// @harness-uid u_gd5h3j7b3y
import {
	estimateRequestInputTokens,
	GeminiDecisionsBudgetError,
	GeminiDecisionsError
} from './geminiDecisionsLedger';
import type {
	DecisionAnswer,
	DecisionQuestion,
	GeminiDecisionsMockCase,
	GeminiDecisionsRequest,
	GeminiDecisionsTransport
} from './geminiDecisions.types';

export const geminiDecisionsMockCases: readonly GeminiDecisionsMockCase[] = [
	'ok',
	'low-confidence',
	'rate-limit',
	'4xx',
	'5xx',
	'timeout',
	'malformed',
	'budget-exceeded'
];

function deterministicUnit(seed: string): number {
	let hash = 2166136261;
	for (let index = 0; index < seed.length; index += 1) {
		hash ^= seed.charCodeAt(index);
		hash = Math.imul(hash, 16777619);
	}
	return (hash >>> 0) / 0xffffffff;
}

function buildChoiceAnswer(
	criteria: Record<string, string>,
	seed: string,
	lowConfidence: boolean
): DecisionAnswer {
	const keys = Object.keys(criteria);
	if (!keys.length)
		throw new GeminiDecisionsError(
			'Choice question requires at least one criterion.',
			'INVALID_REQUEST'
		);
	const index = Math.floor(deterministicUnit(seed) * keys.length) % keys.length;
	const winner = keys[index];
	const winnerProb = lowConfidence ? 0.52 : 0.88;
	const otherProb = keys.length > 1 ? Number(((1 - winnerProb) / (keys.length - 1)).toFixed(4)) : 0;
	const probabilities: Record<string, number> = {};
	for (const key of keys) probabilities[key] = key === winner ? winnerProb : otherProb;
	return { choice: winner, probabilities, confidence: lowConfidence ? 0.25 : 0.89 };
}

function buildQuestionAnswer(
	key: string,
	question: DecisionQuestion,
	seed: string,
	lowConfidence: boolean
): DecisionAnswer {
	const fullSeed = `${seed}:${key}:${question.instructions}`;
	if (question.type === 'noul') {
		const noul = lowConfidence
			? 0.52
			: Number((0.15 + deterministicUnit(fullSeed) * 0.75).toFixed(3));
		return { noul, confidence: lowConfidence ? 0.25 : 0.87 };
	}
	if (question.type === 'choice') {
		return buildChoiceAnswer(question.criteria, fullSeed, lowConfidence);
	}
	const levels =
		(Array.isArray(question.criteria)
			? question.criteria.length
			: Object.keys(question.criteria).length) || 5;
	const score = lowConfidence
		? Number(((levels + 1) / 2).toFixed(2))
		: Number((1 + deterministicUnit(fullSeed) * (levels - 1)).toFixed(2));
	return { score, confidence: lowConfidence ? 0.25 : 0.86 };
}

function throwMockFailure(mockCase: GeminiDecisionsMockCase): void {
	if (mockCase === 'rate-limit')
		throw new GeminiDecisionsError('MOCK Gemini Decisions HTTP 429: rate limited.', 'RATE_LIMIT');
	if (mockCase === '4xx')
		throw new GeminiDecisionsError(
			'MOCK Gemini Decisions HTTP 403: invalid API key.',
			'AUTH_ERROR'
		);
	if (mockCase === '5xx')
		throw new GeminiDecisionsError(
			'MOCK Gemini Decisions HTTP 500: upstream error.',
			'UPSTREAM_ERROR'
		);
	if (mockCase === 'timeout')
		throw new GeminiDecisionsError('MOCK Gemini Decisions request timed out.', 'TIMEOUT');
	if (mockCase === 'malformed')
		throw new GeminiDecisionsError(
			'MOCK Gemini Decisions returned malformed JSON.',
			'MALFORMED_RESPONSE'
		);
	if (mockCase === 'budget-exceeded') {
		throw new GeminiDecisionsBudgetError('MOCK Gemini Decisions monthly budget exceeded.');
	}
}

export function createMockGeminiDecisionsTransport(
	mockCase: GeminiDecisionsMockCase = 'ok'
): GeminiDecisionsTransport {
	return {
		kind: 'mock',
		async decide(request: GeminiDecisionsRequest) {
			if (mockCase !== 'ok' && mockCase !== 'low-confidence') throwMockFailure(mockCase);
			const seed = `${request.trial}:${JSON.stringify(request.input)}`;
			const lowConfidence = mockCase === 'low-confidence';
			const answers: Record<string, DecisionAnswer> = {};
			for (const [key, question] of Object.entries(request.questions)) {
				answers[key] = buildQuestionAnswer(key, question, seed, lowConfidence);
			}
			return { answers, inputTokens: estimateRequestInputTokens(request) };
		}
	};
}
