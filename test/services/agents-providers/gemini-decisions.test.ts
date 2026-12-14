import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GeminiDecisionsService } from '../../../src/services/agents-providers/GeminiDecisionsService';
import {
	appendLedgerEntry,
	costUsdForInputTokens,
	GeminiDecisionsBudgetError,
	readLedgerEntries
} from '../../../src/services/agents-providers/gemini-decisions-service/geminiDecisionsLedger';
import {
	GEMINI_DECISIONS_ENDPOINT,
	type GeminiDecisionsBudgetAlert,
	type GeminiDecisionsRequest
} from '../../../src/services/agents-providers/gemini-decisions-service/geminiDecisions.types';

const sampleRequest: GeminiDecisionsRequest = {
	trial: 'trial-smoke',
	input: [
		'Button aligns with design crop.',
		{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }
	],
	questions: {
		matches_design: { type: 'noul', instructions: 'Does the built part match the design crop?' },
		category: {
			type: 'choice',
			instructions: 'Pick the report category.',
			criteria: { bug: 'Defect', question: 'Question', duplicate: 'Already reported' }
		},
		quality: {
			type: 'score',
			instructions: 'Rate visual fidelity.',
			criteria: { '1': 'Broken', '2': 'Acceptable', '3': 'Exact match' }
		}
	}
};

const tempDirs: string[] = [];

async function makeTempLogPath(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'gemini-decisions-test-'));
	tempDirs.push(dir);
	return join(dir, 'gemini-decisions.jsonl');
}

async function seedSpend(logPath: string, timestamp: string, estimatedUsd: number): Promise<void> {
	await appendLedgerEntry(logPath, {
		timestamp,
		trial: 'seed',
		model: 'gemini-decision-1',
		inputTokens: Math.round(estimatedUsd * 10_000_000),
		estimatedUsd,
		latencyMs: 50,
		mock: false,
		status: 'ok'
	});
}

afterEach(async () => {
	vi.restoreAllMocks();
	while (tempDirs.length) {
		const dir = tempDirs.pop();
		if (dir) await rm(dir, { recursive: true, force: true });
	}
});

const failureMockCases = [
	'rate-limit',
	'4xx',
	'5xx',
	'timeout',
	'malformed',
	'budget-exceeded'
] as const;

describe('GeminiDecisionsService mock mode', () => {
	it('returns deterministic mock answers with zero HTTP calls and logs MOCK', async () => {
		const quotaLogPath = await makeTempLogPath();
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const info = vi.fn();
		const service = new GeminiDecisionsService({
			environment: 'test',
			mock: true,
			quotaLogPath,
			logger: { info, warn: vi.fn() }
		});
		const first = await service.decide(sampleRequest);
		const second = await service.decide(sampleRequest);

		expect(info).toHaveBeenCalledWith('MOCK Gemini Decisions API enabled');
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(first.mock).toBe(true);
		expect(first.estimatedUsd).toBe(0);
		expect(first.answers).toEqual(second.answers);
		expect((await readLedgerEntries(quotaLogPath)).length).toBe(2);
	});

	it('refuses to enable mock mode in production', () => {
		expect(() => new GeminiDecisionsService({ environment: 'production', mock: true })).toThrow(
			'cannot be enabled in production'
		);
	});

	it('covers low-confidence and failure fixtures without network calls', async () => {
		const quotaLogPath = await makeTempLogPath();
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const logger = { info: vi.fn(), warn: vi.fn() };
		const lowConf = new GeminiDecisionsService({
			environment: 'test',
			mock: true,
			mockCase: 'low-confidence',
			quotaLogPath,
			logger
		});
		expect((await lowConf.decide(sampleRequest)).answers.matches_design.confidence).toBe(0.25);

		for (const mockCase of failureMockCases) {
			const svc = new GeminiDecisionsService({
				environment: 'test',
				mock: true,
				mockCase,
				quotaLogPath,
				logger
			});
			await expect(svc.decide(sampleRequest)).rejects.toThrow();
		}
		expect(fetchSpy).not.toHaveBeenCalled();
	});
});

describe('GeminiDecisionsService budget guard', () => {
	it('enforces the hard $10/month cap, ignores prior months, and alerts once at 80%', async () => {
		const quotaLogPath = await makeTempLogPath();
		await seedSpend(quotaLogPath, '2026-11-28T12:00:00.000Z', 9.0);
		await seedSpend(quotaLogPath, '2026-12-01T12:00:00.000Z', 7.95);
		const alerts: GeminiDecisionsBudgetAlert[] = [];
		const transportDecide = vi.fn().mockResolvedValue({
			answers: { matches_design: { noul: 0.91, confidence: 0.94 } },
			inputTokens: 1_000_000
		});
		const service = new GeminiDecisionsService({
			environment: 'test',
			mock: false,
			monthlyBudgetUsd: 10,
			quotaLogPath,
			now: () => new Date('2026-12-08T15:00:00.000Z'),
			onBudgetAlert: (alert) => {
				alerts.push(alert);
			},
			transport: { kind: 'live', decide: transportDecide }
		});
		const res1 = await service.decide(sampleRequest);
		expect(res1.estimatedUsd).toBe(costUsdForInputTokens(1_000_000));
		expect(res1.monthlySpendUsd).toBe(8.05);
		expect(alerts).toHaveLength(1);

		await service.decide(sampleRequest);
		expect(alerts).toHaveLength(1);

		await seedSpend(quotaLogPath, '2026-12-08T14:59:00.000Z', 1.85);
		transportDecide.mockClear();
		await expect(service.decide(sampleRequest)).rejects.toThrow(GeminiDecisionsBudgetError);
		expect(transportDecide).not.toHaveBeenCalled();
	});
});

describe('GeminiDecisionsService live transport', () => {
	it('enforces per-run maxRunUsd cap and redacts API keys from live errors', async () => {
		const quotaLogPath = await makeTempLogPath();
		const fakeKey = 'AIza-secret-test-key-do-not-leak';
		const fetchFn = vi.fn().mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					answers: { matches_design: { noul: 0.84, confidence: 0.9 } },
					usageMetadata: { promptTokenCount: 500_000 }
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			)
		);
		const service = new GeminiDecisionsService({
			environment: 'test',
			mock: false,
			apiKey: fakeKey,
			maxRunUsd: 0.05,
			quotaLogPath,
			fetchFn: fetchFn as unknown as typeof fetch
		});
		const ok = await service.decide(sampleRequest);
		expect(fetchFn).toHaveBeenCalledWith(
			GEMINI_DECISIONS_ENDPOINT,
			expect.objectContaining({ method: 'POST' })
		);
		expect(ok.estimatedUsd).toBe(0.05);
		await expect(service.decide(sampleRequest)).rejects.toThrow(GeminiDecisionsBudgetError);
		expect(fetchFn).toHaveBeenCalledTimes(1);

		const failingFetch = vi
			.fn()
			.mockResolvedValue(new Response(`Invalid key ${fakeKey}`, { status: 403 }));
		const failingService = new GeminiDecisionsService({
			environment: 'test',
			mock: false,
			apiKey: fakeKey,
			quotaLogPath,
			fetchFn: failingFetch as unknown as typeof fetch
		});
		await expect(failingService.decide(sampleRequest)).rejects.toThrow('[REDACTED]');
		await expect(failingService.decide(sampleRequest)).rejects.not.toThrow(fakeKey);
	});
});
