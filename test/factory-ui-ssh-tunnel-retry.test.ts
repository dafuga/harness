import { describe, expect, it } from 'vitest';
import { isLimitStepFailure, isResumableStepFailure } from '../src/commands/development-tooling/factory-command/factoryRunResume';
import { resolveUiPartTransportHost } from '../src/commands/development-tooling/factory-command/factoryRunUiPartHost';
import { createSingleSshTrackerRunner } from '../src/commands/development-tooling/factory-command/factoryRunUiPartSingleSsh';
import {
	isSshConnectionError,
	runSshWithConnectionRetry,
	SSH_TUNNEL_RETRY_DELAYS_MS
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartSshRetry';
import {
	createTrackerUiPartRunner,
	isSingleSshFallbackableTransportError
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTrackerRunner';
import { runUiVisualRepairLoop } from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';

describe('F: MB2 SSH tunnel-drop retry and non-part-failure stop', () => {
	it('uses 10, 20, 40, 60, 60 s backoff schedule (~3 minutes total)', () => {
		expect(SSH_TUNNEL_RETRY_DELAYS_MS).toEqual([10_000, 20_000, 40_000, 60_000, 60_000]);
	});

	it('retries transient SSH drops (exit 255 / Connection closed by UNKNOWN port 65535) and recovers without part failure', async () => {
		const waits: number[] = [];
		let calls = 0;
		const runner = createTrackerUiPartRunner({
			env: { TRACKER_RUN_ID: '42', VITEST: 'true' },
			sleep: async (ms) => {
				waits.push(ms);
			},
			command: async () => {
				calls += 1;
				if (calls <= 2) {
					return { code: 255, stdout: Buffer.alloc(0), stderr: 'Connection closed by UNKNOWN port 65535\n' };
				}
				return { code: 0, stdout: Buffer.from('ok'), stderr: '' };
			}
		});

		const host = resolveUiPartTransportHost();
		const res = await runner(['tracker', 'host-work', 'ssh', host, '--', 'ssh', host, 'mkdir', '-p', '/tmp/x']);
		expect(res.exitCode).toBe(0);
		expect(calls).toBe(3);
		expect(waits).toEqual([10_000, 20_000]);
	});

	it('retries single-SSH tunnel drops and stops with HOST_UNREACHABLE ("MB2 not reachable") after 10/20/40/60/60 s', async () => {
		const waits: number[] = [];
		let calls = 0;
		const runner = createSingleSshTrackerRunner({
			env: { TRACKER_RUN_ID: '42' },
			sleep: async (ms) => {
				waits.push(ms);
			},
			command: async () => {
				calls += 1;
				return { code: 255, stdout: Buffer.alloc(0), stderr: 'Connection closed by UNKNOWN port 65535\n' };
			}
		});

		let caught: unknown;
		try {
			await runner(['tracker', 'host-work', 'ssh', 'render-host', '--', 'ssh', 'render-host', 'bash'], Buffer.from('tar'));
		} catch (err) {
			caught = err;
		}
		expect(calls).toBe(6);
		expect(waits).toEqual([10_000, 20_000, 40_000, 60_000, 60_000]);
		expect(caught).toBeInstanceOf(Error);
		const err = caught as Error & { code?: string; stage?: string; resumable?: boolean };
		expect(err.message).toContain('MB2 not reachable');
		expect(err.code).toBe('HOST_UNREACHABLE');
		expect(err.stage).toBe('host');
		expect(err.resumable).toBe(true);
		// Exhausted HOST_UNREACHABLE must not fall back to legacy multi-SSH
		expect(isSingleSshFallbackableTransportError(err)).toBe(false);
	});

	it('does NOT wait or retry on non-connection remote failures', async () => {
		const waits: number[] = [];
		let calls = 0;
		const res = await runSshWithConnectionRetry(
			async () => {
				calls += 1;
				return { code: 1, stdout: Buffer.alloc(0), stderr: 'UI part remote failed: Eye review did not pass' };
			},
			{
				sleep: async (ms) => {
					waits.push(ms);
				}
			}
		);
		expect(calls).toBe(1);
		expect(waits).toEqual([]);
		expect(res.code).toBe(1);
		expect(isSshConnectionError(42, 'HARNESS_PLAN_COMMIT_MISSING=1')).toBe(false);
		expect(isSshConnectionError(255, 'Connection closed by UNKNOWN port 65535')).toBe(true);
	});

	it('treats HOST_UNREACHABLE / "MB2 not reachable" as resumable limit failure with zero model repair rounds', async () => {
		const receipt = {
			stepId: 'test-part-and-eye-review',
			status: 'failed' as const,
			errorCode: 'HOST_UNREACHABLE',
			error: 'MB2 not reachable: Connection closed by UNKNOWN port 65535'
		};
		expect(isLimitStepFailure(receipt as never)).toBe(true);
		expect(isResumableStepFailure('UIBuildFactory', receipt as never)).toBe(true);

		let stepCalls = 0;
		const loop = await runUiVisualRepairLoop({
			triggerStep: 'test-part-and-eye-review',
			initialError: 'MB2 not reachable: Connection closed by UNKNOWN port 65535',
			bag: {},
			runStep: async () => {
				stepCalls += 1;
				return { failed: true, error: 'should not run' };
			}
		});
		expect(loop.recovered).toBe(false);
		expect(loop.rounds).toEqual([]);
		expect(stepCalls).toBe(0);
	});
});
