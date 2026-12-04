import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { coalesced } from '../../packages/reports/src/lib/projects-sessions/realtime/coalesced';

test('Starts a new refresh after an idle period', async () => {
	const work = vi.fn(async () => undefined);
	const refresh = coalesced(work);
	const first = await refresh();
	const second = await refresh();
	expect(work).toHaveBeenCalledTimes(2);
	expect(first).toBeUndefined();
	expect(second).toBeUndefined();
	const output = { firstResolved: first === undefined, secondResolved: second === undefined };
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-realtime-coalesced',
			symbol: 'coalesced',
			state: 'starts-a-new-refresh-after-an-idle-period',
			evidence: 'examples-cases',
			file: 'starts-a-new-refresh-after-an-idle-period.json'
		},
		[
			{
				name: 'two sequential requests after each refresh completes',
				input: { requests: 2 },
				output
			}
		]
	);
});

test('Coalesces a burst while one refresh is pending', async () => {
	let resolveFirst: (() => void) | undefined;
	const work = vi.fn(
		() =>
			new Promise<void>((resolve) => {
				if (work.mock.calls.length === 1) resolveFirst = resolve;
				else resolve();
			})
	);
	const refresh = coalesced(work);
	const firstRequest = refresh();
	const burst = [refresh(), refresh(), refresh()];
	expect(work).toHaveBeenCalledTimes(1);
	expect(resolveFirst).toBeDefined();
	resolveFirst?.();
	const outputs = await Promise.all([firstRequest, ...burst]);
	expect(work).toHaveBeenCalledTimes(2);
	expect(outputs.every((value) => value === undefined)).toBe(true);
	const output = { workCalls: work.mock.calls.length, requestsResolved: outputs.length };
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-realtime-coalesced',
			symbol: 'coalesced',
			state: 'coalesces-a-burst-while-one-refresh-is-pending',
			evidence: 'examples-cases',
			file: 'coalesces-a-burst-while-one-refresh-is-pending.json'
		},
		[
			{
				name: 'three events arrive during the held first refresh',
				input: { pendingRequests: 3 },
				output
			}
		]
	);
});

test('Recovers from a rejected refresh', async () => {
	let calls = 0;
	const work = vi.fn(async () => {
		calls += 1;
		if (calls === 1) throw new Error('refresh failed');
	});
	const refresh = coalesced(work);
	const rejectedRefresh = await refresh();
	const recoveredRefresh = await refresh();
	expect(work).toHaveBeenCalledTimes(2);
	expect(rejectedRefresh).toBeUndefined();
	expect(recoveredRefresh).toBeUndefined();
	const output = { calls: work.mock.calls.length, recovered: recoveredRefresh === undefined };
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-realtime-coalesced',
			symbol: 'coalesced',
			state: 'recovers-from-a-rejected-refresh',
			evidence: 'examples-cases',
			file: 'recovers-from-a-rejected-refresh.json'
		},
		[
			{
				name: 'a rejected read is followed by a successful request',
				input: { firstWorkRejects: true },
				output
			}
		]
	);
});
