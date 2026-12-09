// @harness-uid u_gd4w4c6t5z
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
	GEMINI_DECISIONS_USD_PER_MILLION_INPUT_TOKENS,
	type DecisionInputPart,
	type GeminiDecisionsLedgerEntry,
	type GeminiDecisionsRequest
} from './geminiDecisions.types';

const TOKENS_PER_IMAGE = 258;
const CHARS_PER_TOKEN = 4;

import { GeminiDecisionsError } from './geminiDecisionsError';

export { GeminiDecisionsError };

export class GeminiDecisionsBudgetError extends GeminiDecisionsError {
	constructor(message: string) {
		super(message, 'BUDGET_EXCEEDED');
		this.name = 'GeminiDecisionsBudgetError';
	}
}

export function utcMonthKey(date: Date): string {
	return date.toISOString().slice(0, 7);
}

export function costUsdForInputTokens(inputTokens: number): number {
	const safe = Math.max(0, inputTokens);
	return Number(((safe / 1_000_000) * GEMINI_DECISIONS_USD_PER_MILLION_INPUT_TOKENS).toFixed(8));
}

function estimatePartTokens(part: DecisionInputPart): number {
	if (typeof part === 'string') return Math.ceil(part.length / CHARS_PER_TOKEN);
	if ('type' in part && part.type === 'text') return Math.ceil(part.text.length / CHARS_PER_TOKEN);
	return TOKENS_PER_IMAGE;
}

export function estimateRequestInputTokens(request: GeminiDecisionsRequest): number {
	const parts = Array.isArray(request.input) ? request.input : [request.input];
	const inputTokens = parts.reduce((sum, part) => sum + estimatePartTokens(part), 0);
	const questionsText = JSON.stringify(request.questions);
	const questionTokens = Math.ceil(questionsText.length / CHARS_PER_TOKEN);
	return Math.max(1, inputTokens + questionTokens);
}

export async function readMonthlySpendUsd(logPath: string, month: string): Promise<number> {
	const entries = await readLedgerEntries(logPath);
	let total = 0;
	for (const entry of entries) {
		if (!entry.mock && entry.status === 'ok' && entry.timestamp.startsWith(month)) {
			total += entry.estimatedUsd;
		}
	}
	return Number(total.toFixed(8));
}

export async function readLedgerEntries(logPath: string): Promise<GeminiDecisionsLedgerEntry[]> {
	let raw: string;
	try {
		raw = await readFile(logPath, 'utf8');
	} catch (error) {
		if ((error as { code?: string }).code === 'ENOENT') return [];
		throw error;
	}
	const entries: GeminiDecisionsLedgerEntry[] = [];
	for (const line of raw.split('\n')) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		try {
			entries.push(JSON.parse(trimmed) as GeminiDecisionsLedgerEntry);
		} catch {
			// Skip corrupted trailing lines so a partial write never breaks budget reads.
		}
	}
	return entries;
}

export async function appendLedgerEntry(
	logPath: string,
	entry: GeminiDecisionsLedgerEntry
): Promise<void> {
	await mkdir(dirname(logPath), { recursive: true });
	await appendFile(logPath, `${JSON.stringify(entry)}\n`, 'utf8');
}
