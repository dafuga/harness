import { describe, expect, test } from 'vitest';
import {
	clearPendingTrackerUnavailable,
	consumePendingTrackerUnavailable,
	runTrackerCommandWithRetry,
	runTrackerHostWorkWithRetry,
	TRACKER_RETRY_DELAYS_MS
} from '../src/commands/development-tooling/factory-command/factoryRunTrackerRetry';
import { createTrackerUiPartRunner } from '../src/commands/development-tooling/factory-command/factoryRunUiPartLocalRunner';

describe('factoryRunTrackerRetry', () => {
	test('default growing backoff totals 120 seconds (2 minutes)', () => {
		const total = TRACKER_RETRY_DELAYS_MS.reduce((sum, ms) => sum + ms, 0);
		expect(total).toBe(120_000);
		for (let i = 1; i < TRACKER_RETRY_DELAYS_MS.length; i++) {
			expect(TRACKER_RETRY_DELAYS_MS[i]).toBeGreaterThan(TRACKER_RETRY_DELAYS_MS[i - 1]);
		}
	});

	test('retries transient native service unavailable and succeeds when tracker recovers', async () => {
		let calls = 0;
		const waits: number[] = [];
		const out = await runTrackerCommandWithRetry(['show', 'abc123'], process.cwd(), {
			delaysMs: [10, 20, 40],
			sleep: async (ms) => {
				waits.push(ms);
			},
			exec: async () => {
				calls += 1;
				if (calls < 3) {
					throw Object.assign(new Error('Command failed'), {
						stderr: 'tracker: native service unavailable. Check the configured supervisor.'
					});
				}
				return { stdout: '[abc123] Build page\n' };
			}
		});
		expect(calls).toBe(3);
		expect(waits).toEqual([10, 20]);
		expect(out).toBe('[abc123] Build page');
	});

	test('throws TRACKER_UNAVAILABLE after retry budget is exhausted on timeout or outage', async () => {
		clearPendingTrackerUnavailable();
		let calls = 0;
		const waits: number[] = [];
		await expect(
			runTrackerCommandWithRetry(['show', 'abc123'], process.cwd(), {
				delaysMs: [5, 10],
				sleep: async (ms) => {
					waits.push(ms);
				},
				exec: async () => {
					calls += 1;
					throw Object.assign(new Error('ETIMEDOUT'), { stderr: 'tracker: native service unavailable' });
				}
			})
		).rejects.toMatchObject({ code: 'TRACKER_UNAVAILABLE' });
		expect(calls).toBe(3);
		expect(waits).toEqual([5, 10]);
		expect(consumePendingTrackerUnavailable()?.message).toContain('TRACKER_UNAVAILABLE');
	});

	test('fails immediately with zero retries on truly missing tracker item', async () => {
		let calls = 0;
		const waits: number[] = [];
		await expect(
			runTrackerCommandWithRetry(['show', 'missing'], process.cwd(), {
				delaysMs: [10, 20],
				sleep: async (ms) => {
					waits.push(ms);
				},
				exec: async () => {
					calls += 1;
					throw Object.assign(new Error('not found'), { stderr: 'Item missing not found' });
				}
			})
		).rejects.toThrow('not found');
		expect(calls).toBe(1);
		expect(waits).toEqual([]);
	});

	test('host-work lease retries transient tracker outage and fails fast on non-transient exit', async () => {
		let calls = 0;
		const waits: number[] = [];
		const runner = createTrackerUiPartRunner({
			env: { TRACKER_RUN_ID: '42' },
			retryDelaysMs: [5, 10],
			sleep: async (ms) => {
				waits.push(ms);
			},
			command: async () => {
				calls += 1;
				if (calls === 1) {
					return { code: 1, stdout: Buffer.from(''), stderr: 'tracker: native service unavailable' };
				}
				return { code: 0, stdout: Buffer.from('ok'), stderr: '' };
			}
		});
		const ok = await runner(['tracker', 'host-work', 'ssh', 'test-render-worker', '--', 'echo', 'ok']);
		expect(ok.exitCode).toBe(0);
		expect(calls).toBe(2);
		expect(waits).toEqual([5]);

		// Non-transient remote error does not retry
		let failCalls = 0;
		const res = await runTrackerHostWorkWithRetry(
			async () => {
				failCalls += 1;
				return { code: 1, stdout: Buffer.from(''), stderr: 'Eye review hard check failed' };
			},
			{ delaysMs: [5, 10], sleep: async () => {} }
		);
		expect(res.code).toBe(1);
		expect(failCalls).toBe(1);
	});
});
