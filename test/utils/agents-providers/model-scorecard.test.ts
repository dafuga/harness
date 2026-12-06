import { describe, expect, it } from 'vitest';
import { Database } from 'bun:sqlite';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { collectRunSignals } from '../../../src/utils/agents-providers/modelRunSignals';
import {
	fitQuotaWeights,
	parseQuotaLog
} from '../../../src/utils/agents-providers/modelQuotaRegression';
import { buildModelScorecard } from '../../../src/utils/agents-providers/modelScorecard';
import { formatModelScorecardTable } from '../../../src/utils/agents-providers/modelScorecardFormat';
import { mockModelScorecard } from '../../../src/utils/agents-providers/modelScorecardMock';

const HOUR = 3_600_000;
const MIN = 60_000;
const BASE = Date.parse('2026-12-06T08:00:00.000Z');

describe('modelRunSignals + modelQuotaRegression + modelScorecard', () => {
	it('adds scorecard signal columns to runs and remote_runs tables', () => {
		const db = new Database(':memory:');
		ensureTrackerRunSchema(db as never);
		for (const table of ['runs', 'remote_runs']) {
			const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
				(c) => c.name
			);
			expect(cols).toContain('ab_arm');
			expect(cols).toContain('task_difficulty');
			expect(cols).toContain('first_try_pass');
			expect(cols).toContain('active_ms');
			expect(cols).toContain('waiting_ms');
			expect(cols).toContain('est_quota_pct');
		}
		db.close();
	});

	it('collects per-run signals with mid-run transcript tokens, latest AB tag, timing, and s02jqc struggle metrics', () => {
		const runs = [
			{
				id: 1,
				node: 'dcnuc3',
				item_id: 'item-a',
				attempt: 1,
				rung: 'gemini-4-hydrogen',
				cli: 'gemini',
				model: 'gemini-4-hydrogen',
				effort: 'high',
				kind: 'feature',
				state: 'finished',
				outcome: 'failed',
				queued_at: BASE,
				started_at: BASE + 2 * MIN,
				ended_at: BASE + 22 * MIN,
				input_tokens: 100_000,
				output_tokens: 10_000,
				cache_read_tokens: 200_000,
				cache_write_tokens: 0,
				cost_usd: 0.4,
				activity_at: BASE + 22 * MIN
			},
			{
				id: 2,
				node: 'dcnuc3',
				item_id: 'item-a',
				attempt: 2,
				rung: 'gemini-4-neon',
				cli: 'gemini',
				model: 'gemini-4-neon',
				effort: 'medium',
				kind: 'feature',
				state: 'finished',
				outcome: 'done',
				queued_at: BASE + 30 * MIN,
				started_at: BASE + 32 * MIN,
				ended_at: BASE + 52 * MIN,
				escalated_from: 1,
				input_tokens: null,
				output_tokens: null,
				cache_read_tokens: null,
				cache_write_tokens: null,
				cost_usd: null,
				activity_at: BASE + 52 * MIN
			},
			{
				id: 3,
				node: 'dcnuc3',
				item_id: 'item-b',
				attempt: 1,
				rung: 'gemini-4-neon',
				cli: 'gemini',
				model: 'gemini-4-neon',
				effort: 'medium',
				kind: 'triage',
				state: 'running',
				outcome: null,
				queued_at: BASE + HOUR,
				started_at: BASE + HOUR + MIN,
				ended_at: null,
				input_tokens: null,
				output_tokens: null,
				cache_read_tokens: null,
				cache_write_tokens: null,
				cost_usd: null,
				activity_at: BASE + HOUR + 5 * MIN
			}
		];

		const items = [
			{
				id: 'item-a',
				title: 'Fix command: check landing path',
				kind: 'feature',
				status: 'done',
				notes_log: [
					{ at: '2026-12-06T08:00:00Z', text: 'AB: hydrogen-high' },
					{ at: '2026-12-06T08:30:00Z', text: 'AB: neon-medium (supersedes hydrogen-high)' },
					{ at: '2026-12-06T08:52:00Z', text: 'Independent check: PASS on first try' }
				]
			},
			{
				id: 'item-b',
				title: 'Check: harness PR 1123',
				kind: 'triage',
				status: 'in_progress',
				notes_log: []
			}
		];

		const transcriptTokensByRun = new Map([
			['item-a:2', { input: 50_000, output: 8_000, cacheRead: 100_000, cacheWrite: 0 }],
			['item-b:3', { input: 20_000, output: 2_000, cacheRead: 40_000, cacheWrite: 0 }]
		]);

		const signals = collectRunSignals({
			runs,
			items,
			transcriptTokensByRun,
			now: BASE + 2 * HOUR
		});

		expect(signals).toHaveLength(3);
		// Superseding AB tag on item-a resolves to neon-medium
		expect(signals[1].abArm).toBe('neon-medium');
		expect(signals[1].tokens.source).toBe('transcript');
		expect(signals[1].tokens.total).toBe(158_000);
		expect(signals[1].activeMs).toBe(20 * MIN);
		expect(signals[1].waitingMs).toBe(2 * MIN);
		expect(signals[1].timeToDoneMs).toBe(52 * MIN);
		expect(signals[1].firstTryPass).toBe(true);
		expect(signals[1].notDoneRunCount).toBe(1);
		// Running item-b exposes idleMs for s02jqc auto-escalation
		expect(signals[2].taskKind).toBe('check');
		expect(signals[2].idleMs).toBe(55 * MIN);
		expect(signals[2].tokens.source).toBe('transcript');
	});

	it('fits non-negative per-model quota weights from quota-log samples and ignores resets', () => {
		const logText = [
			'2026-12-06T08:00:00Z gemini weekly_left=90%',
			'2026-12-06T08:30:00Z gemini weekly_left=86%',
			'2026-12-06T09:00:00Z gemini weekly_left=84%',
			'2026-12-06T09:30:00Z gemini weekly_left=100%', // weekly reset -> ignored
			'2026-12-06T10:00:00Z gemini weekly_left=95%'
		].join('\n');

		const samples = parseQuotaLog(logText);
		expect(samples).toHaveLength(5);

		const intervalTokens = [
			{
				start: Date.parse('2026-12-06T08:00:00Z'),
				end: Date.parse('2026-12-06T08:30:00Z'),
				tokensByModel: { 'gemini-4-neon:medium': 1_000_000 }
			},
			{
				start: Date.parse('2026-12-06T08:30:00Z'),
				end: Date.parse('2026-12-06T09:00:00Z'),
				tokensByModel: { 'gemini-4-hydrogen:high': 1_000_000 }
			},
			{
				start: Date.parse('2026-12-06T09:30:00Z'),
				end: Date.parse('2026-12-06T10:00:00Z'),
				tokensByModel: { 'gemini-4-neon:medium': 1_000_000, 'gemini-4-hydrogen:high': 500_000 }
			}
		];

		const fit = fitQuotaWeights(samples, intervalTokens);
		expect(fit.intervalsUsed).toBe(3);
		expect(fit.weights['gemini-4-neon:medium']).toBeGreaterThan(2.5);
		expect(fit.weights['gemini-4-hydrogen:high']).toBeGreaterThan(1.0);
		expect(fit.weights['gemini-4-neon:medium']).toBeGreaterThan(
			fit.weights['gemini-4-hydrogen:high']
		);
		expect(fit.limitations.length).toBeGreaterThan(0);
	});

	it('aggregates scorecard charging retries to owning task and formats CLI table', () => {
		const runs = [
			{
				id: 10,
				node: 'dcnuc3',
				item_id: 't1',
				attempt: 1,
				rung: 'gemini-4-hydrogen',
				cli: 'gemini',
				model: 'gemini-4-hydrogen',
				effort: 'high',
				ab_arm: 'hydrogen-high',
				kind: 'feature',
				state: 'finished',
				outcome: 'failed',
				queued_at: BASE,
				started_at: BASE + MIN,
				ended_at: BASE + 11 * MIN,
				input_tokens: 200_000,
				output_tokens: 20_000,
				cache_read_tokens: 0,
				cache_write_tokens: 0,
				cost_usd: 0.5
			},
			{
				id: 11,
				node: 'dcnuc3',
				item_id: 't1',
				attempt: 2,
				rung: 'gemini-4-hydrogen',
				cli: 'gemini',
				model: 'gemini-4-hydrogen',
				effort: 'high',
				ab_arm: 'hydrogen-high',
				kind: 'feature',
				state: 'finished',
				outcome: 'done',
				queued_at: BASE + 15 * MIN,
				started_at: BASE + 16 * MIN,
				ended_at: BASE + 26 * MIN,
				input_tokens: 180_000,
				output_tokens: 20_000,
				cache_read_tokens: 0,
				cache_write_tokens: 0,
				cost_usd: 0.4,
				first_try_pass: 0
			},
			{
				id: 12,
				node: 'dcnuc3',
				item_id: 't2',
				attempt: 1,
				rung: 'gemini-4-neon',
				cli: 'gemini',
				model: 'gemini-4-neon',
				effort: 'medium',
				ab_arm: 'neon-medium',
				kind: 'feature',
				state: 'finished',
				outcome: 'done',
				queued_at: BASE,
				started_at: BASE + MIN,
				ended_at: BASE + 13 * MIN,
				input_tokens: 100_000,
				output_tokens: 15_000,
				cache_read_tokens: 0,
				cache_write_tokens: 0,
				cost_usd: 0.3,
				first_try_pass: 1
			}
		];

		const signals = collectRunSignals({ runs, now: BASE + HOUR });
		const scorecard = buildModelScorecard(signals, {
			weights: { 'gemini-4-hydrogen:high': 2.0, 'gemini-4-neon:medium': 3.5 },
			intervalsUsed: 4,
			r2: 0.82,
			limitations: ['Quota log rounds weekly % to whole integers.']
		});

		const hRow = scorecard.rows.find((r) => r.arm === 'hydrogen-high');
		const nRow = scorecard.rows.find((r) => r.arm === 'neon-medium');
		expect(hRow).toBeDefined();
		expect(nRow).toBeDefined();
		// Retry tokens on t1 are charged together to hydrogen-high
		expect(hRow!.medianTokensPerDoneTask).toBe(420_000);
		expect(hRow!.medianActiveMs).toBe(20 * MIN);
		expect(hRow!.medianWaitingMs).toBe(6 * MIN);
		expect(hRow!.medianTimeToDoneMs).toBe(26 * MIN);
		expect(hRow!.firstTryPct).toBe(0);
		expect(nRow!.medianTokensPerDoneTask).toBe(115_000);
		expect(nRow!.firstTryPct).toBe(100);
		expect(nRow!.confidence).toBe('low');

		const table = formatModelScorecardTable(scorecard);
		expect(table).toContain('arm/model');
		expect(table).toContain('hydrogen-high');
		expect(table).toContain('neon-medium');
		expect(table).toContain('Limitations');
	});

	it('produces deterministic mock scorecard with mock flag set', () => {
		const mock = mockModelScorecard(BASE);
		expect(mock.mock).toBe(true);
		expect(mock.rows.length).toBeGreaterThanOrEqual(3);
		expect(mock.rows.some((r) => r.arm === 'neon-medium')).toBe(true);
		expect(mock.rows.some((r) => r.arm === 'hydrogen-high')).toBe(true);
	});
});
