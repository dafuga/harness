import { expect, test } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { TrackerSupervisorService } from '../../../src/services/projects-sessions/TrackerSupervisorService';
import { trackerNodeApi } from '../../../src/services/projects-sessions/tracker-node-service/trackerNodeListeners';
import { trackerQuotaUsageResponse } from '../../../src/services/projects-sessions/tracker-node-service/trackerQuotaUsageResponse';
import { homeQuotaUsage } from '../../../packages/reports/src/lib/projects-sessions/hub-home/homeQuotaUsage';
import { withTempDir } from '../../support/temporary';
import type { WatchdogPane } from '../../../src/services/projects-sessions/WatchdogPaneService.types';
import {
	baseNow,
	geminiIdleScreen,
	makeMockPane,
	minute,
	seedLiveRun,
	tickEscalation,
	type WatchdogRuntimeCtx
} from './tracker-struggle-escalation.fixture';

const signal = new AbortController().signal;

async function assertCheckerEscalate(ctx: WatchdogRuntimeCtx, chkId: string) {
	const res = await trackerNodeApi(
		new Request(`http://tracker-fixture.invalid/items/${chkId}/escalate`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ reason: 'worker floundering on tests' })
		}),
		ctx.runtime,
		new TrackerSupervisorService(ctx.runtime),
		'fence'
	);
	expect(res.status).toBe(200);
	await ctx.runtime.watchdog!.tick(signal);
	expect(ctx.stoppedRuns).toContain(40);
	expect(ctx.items.getStored(chkId).model).toBe('gemini-4-hydrogen:high');

	await ctx.runtime.telemetry?.(signal);
	const quotaRes = trackerQuotaUsageResponse(ctx.runtime.fleetSamples?.() ?? []);
	const { reports } = (await quotaRes.json()) as {
		reports: Array<{
			node: string;
			usage: { escalations?: Array<{ itemId: string; reason: string; toModel: string }> };
		}>;
	};
	expect(reports[0]?.usage.escalations?.[0]).toMatchObject({
		itemId: chkId,
		toModel: 'gemini-4-hydrogen:high',
		reason: expect.stringContaining('worker floundering on tests')
	});
	const home = homeQuotaUsage(reports as never, baseNow);
	expect(home.escalations?.[0]).toMatchObject({ itemId: chkId });
}

async function assertCheckerFailVerdict(
	ctx: WatchdogRuntimeCtx & { setPanes: (p: WatchdogPane[]) => void }
) {
	const failId = 'fail123456';
	const failToken = seedLiveRun(ctx.db, {
		id: 51,
		itemId: failId,
		effort: 'high',
		startedAt: baseNow - 20 * minute
	});
	ctx.runtime.store.appendLocal({
		itemId: failId,
		fields: {
			title: 'Task with checker FAIL verdict',
			kind: 'task',
			status: 'in_progress',
			computer: 'dcnuc3',
			model: 'gemini-4-hydrogen:high',
			auto: failToken,
			'note+': 'independent checker verdict: FAIL (missing proof on edge case)'
		}
	});
	ctx.setPanes([
		makeMockPane(failId, 51, { activity: baseNow - 2 * minute, screen: geminiIdleScreen })
	]);
	await ctx.runtime.watchdog!.tick(signal);
	expect(ctx.stoppedRuns).toContain(51);
	expect(ctx.items.getStored(failId).model).toBe('gemini-4-neon:medium');
}

test('independent checker escalate CLI/API and FAIL verdict trigger escalation and record in quota analytics', () =>
	withTempDir('struggle-checker-', async (root) => {
		expect(
			nativeTrackerArgs(['escalate', 'chk123', 'worker floundering on tests']).request
		).toEqual({
			method: 'POST',
			path: '/items/chk123/escalate',
			body: { reason: 'worker floundering on tests' }
		});
		const chkId = 'chk1234567';
		const ctx = await tickEscalation(root, (c, setPanes) => {
			const token = seedLiveRun(c.db, {
				id: 40,
				itemId: chkId,
				effort: 'medium',
				startedAt: baseNow - 20 * minute
			});
			c.runtime.store.appendLocal({
				itemId: chkId,
				fields: {
					title: 'Task checked by independent checker',
					kind: 'task',
					status: 'in_progress',
					computer: 'dcnuc3',
					model: 'gemini-4-hydrogen:medium',
					auto: token
				}
			});
			setPanes([
				makeMockPane(chkId, 40, { activity: baseNow - 2 * minute, screen: geminiIdleScreen })
			]);
		});
		try {
			await assertCheckerEscalate(ctx, chkId);
			await assertCheckerFailVerdict(ctx);
		} finally {
			ctx.db.close();
		}
	}));
