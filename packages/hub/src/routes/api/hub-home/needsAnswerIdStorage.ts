import { askIdentityKey } from '$reports/lib/projects-sessions/hub-home/homeChatInput';
import type { AnswerIdStorage, NeedsAsk } from './needsAnswerClient.types';

const answerIdPrefix = 'harness:needs-answer-id:';
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AnswerKeyInput = Pick<NeedsAsk, 'agentId' | 'itemId' | 'question'> &
	Partial<Pick<NeedsAsk, 'since' | 'options'>>;

function defaultStorage(): AnswerIdStorage | null {
	try {
		const candidate =
			(globalThis as { sessionStorage?: AnswerIdStorage; localStorage?: AnswerIdStorage })
				.sessionStorage ??
			(globalThis as { localStorage?: AnswerIdStorage }).localStorage;
		return candidate && typeof candidate.getItem === 'function' ? candidate : null;
	} catch {
		return null;
	}
}

function answerIdKey(ask: AnswerKeyInput): string {
	return `${answerIdPrefix}${askIdentityKey(ask)}`;
}

/**
 * Returns one stable UUID per open question (keyed by question identity, not just itemId),
 * persisted in browser storage so retries AND page reloads after an unclear timeout reuse the same id.
 */
export function stableAnswerId(
	ask: AnswerKeyInput,
	storage: AnswerIdStorage | null = defaultStorage()
): string {
	const key = answerIdKey(ask);
	if (storage) {
		try {
			const existing = storage.getItem(key);
			if (existing && uuidRe.test(existing)) return existing;
		} catch {
			// Fall back to generating a fresh UUID if storage is unavailable.
		}
	}
	const generated = crypto.randomUUID();
	if (storage) {
		try {
			storage.setItem(key, generated);
		} catch {
			// Ignore storage quota/privacy failures.
		}
	}
	return generated;
}

/** Clears the stored answerId for a question once delivery is settled so sessionStorage does not grow. */
export function clearAnswerId(
	ask: AnswerKeyInput,
	storage: AnswerIdStorage | null = defaultStorage()
): void {
	if (!storage) return;
	try {
		storage.removeItem(answerIdKey(ask));
	} catch {
		// Ignore storage failures.
	}
}
