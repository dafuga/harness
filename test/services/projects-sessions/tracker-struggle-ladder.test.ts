import { expect, test } from 'vitest';
import { withTempDir } from '../../support/temporary';
import {
	baseNow,
	hour,
	makeMockPane,
	minute,
	seedLiveRun,
	tickEscalation,
	type WatchdogRuntimeCtx
} from './tracker-struggle-escalation.fixture';

const signal = new AbortController().signal;

function seedMultiRunItem(c: WatchdogRuntimeCtx, itemId: string) {
	seedLiveRun(c.db, {
		id: 10,
		itemId,
		effort: 'medium',
		state: 'finished',
		outcome: 'failed',
		endedAt: baseNow - 9 * hour
	});
	seedLiveRun(c.db, {
		id: 11,
		itemId,
		effort: 'medium',
		state: 'finished',
		outcome: 'abandoned',
		failureReason: 'session exited without tracker done',
		endedAt: baseNow - 7 * hour
	});
	const token = seedLiveRun(c.db, {
		id: 12,
		itemId,
		attempt: 3,
		effort: 'medium',
		startedAt: baseNow - 10 * minute
	});
	c.runtime.store.appendLocal({
		itemId,
		fields: {
			title: 'Task with 2 prior not-done runs',
			kind: 'task',
			status: 'in_progress',
			computer: 'dcnuc3',
			model: 'gemini-4-hydrogen:medium',
			auto: token
		}
	});
}

function seedCommandFixAndNeon(c: WatchdogRuntimeCtx, cmdFixId: string, neonId: string) {
	const t2 = seedLiveRun(c.db, {
		id: 20,
		itemId: cmdFixId,
		attempt: 2,
		effort: 'medium',
		startedAt: baseNow - 10 * minute
	});
	c.runtime.store.appendLocal({
		itemId: cmdFixId,
		fields: {
			title: 'Tool fix: Reminders whole-page build failures',
			kind: 'task',
			status: 'in_progress',
			computer: 'dcnuc3',
			model: 'gemini-4-hydrogen:medium',
			auto: t2
		}
	});
	const t3 = seedLiveRun(c.db, {
		id: 30,
		itemId: neonId,
		attempt: 1,
		model: 'gemini-4-neon',
		effort: 'medium',
		startedAt: baseNow - 3 * hour
	});
	c.runtime.store.appendLocal({
		itemId: neonId,
		fields: {
			title: 'Hard task struggling on Neon medium',
			kind: 'task',
			status: 'in_progress',
			computer: 'dcnuc3',
			model: 'gemini-4-neon:medium',
			auto: t3
		}
	});
}

function seedHardestNeon(c: WatchdogRuntimeCtx, hardestId: string) {
	const t4 = seedLiveRun(c.db, {
		id: 31,
		itemId: hardestId,
		attempt: 1,
		model: 'gemini-4-neon',
		effort: 'medium',
		startedAt: baseNow - 3 * hour
	});
	c.runtime.store.appendLocal({
		itemId: hardestId,
		fields: {
			title: '[hardest] Hardest task struggling on Neon medium',
			kind: 'task',
			status: 'in_progress',
			computer: 'dcnuc3',
			model: 'gemini-4-neon:medium',
			auto: t4
		}
	});
}

test('escalates >=2 not-done runs and command-fix 2nd attempt on Hydrogen:medium->Neon:low->Neon:medium->Neon:high (hardest only) with 6h cap', () =>
	withTempDir('struggle-ladder-', async (root) => {
		const multiId = 'multi12345';
		const cmdFixId = 'cmdfix1234';
		const neonId = 'neon123456';
		const hardestId = 'hard123456';
		const ctx = await tickEscalation(root, (c, setPanes) => {
			seedMultiRunItem(c, multiId);
			seedCommandFixAndNeon(c, cmdFixId, neonId);
			seedHardestNeon(c, hardestId);
			setPanes([
				makeMockPane(multiId, 12, { activity: baseNow - 5 * minute }),
				makeMockPane(cmdFixId, 20, { activity: baseNow - 5 * minute }),
				makeMockPane(neonId, 30, { activity: baseNow - 3 * hour, createdAt: baseNow - 3 * hour }),
				makeMockPane(hardestId, 31, { activity: baseNow - 3 * hour, createdAt: baseNow - 3 * hour })
			]);
		});
		try {
			expect(ctx.stoppedRuns).toEqual(expect.arrayContaining([12, 20, 30, 31]));
			expect(ctx.items.getStored(multiId).model).toBe('gemini-4-neon:low');
			expect(ctx.items.getStored(cmdFixId).model).toBe('gemini-4-neon:low');
			const neonItem = ctx.items.getStored(neonId);
			expect(neonItem.model).toBe('gemini-4-neon:medium');
			expect(neonItem.needs_daniel).toBe(true);
			const hardestItem = ctx.items.getStored(hardestId);
			expect(hardestItem.model).toBe('gemini-4-neon:high');
			expect(hardestItem.needs_daniel).toBe(false);

			ctx.advance(2 * hour);
			const t1b = seedLiveRun(ctx.db, {
				id: 13,
				itemId: multiId,
				attempt: 4,
				model: 'gemini-4-neon',
				effort: 'low',
				startedAt: baseNow + 2 * hour - 5 * minute
			});
			ctx.runtime.store.appendLocal({ itemId: multiId, fields: { auto: t1b } });
			ctx.setPanes([makeMockPane(multiId, 13, { activity: baseNow + 2 * hour - 5 * minute })]);
			await ctx.runtime.watchdog!.tick(signal);
			expect(ctx.stoppedRuns).not.toContain(13);
			expect(ctx.items.getStored(multiId).model).toBe('gemini-4-neon:low');
		} finally {
			ctx.db.close();
		}
	}));
