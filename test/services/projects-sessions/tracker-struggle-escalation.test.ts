import { expect, test } from 'vitest';
import { WatchdogPaneService } from '../../../src/services/projects-sessions/WatchdogPaneService';
import { withTempDir } from '../../support/temporary';
import {
	agyTrustScreen,
	baseNow,
	hour,
	makeMockPane,
	minute,
	seedLiveRun,
	tickEscalation,
	type WatchdogRuntimeCtx
} from './tracker-struggle-escalation.fixture';

function seedAmc0km(c: WatchdogRuntimeCtx) {
	const amcId = 'amc0kmr9ny';
	const waitId = 'wait001234';
	const t1 = seedLiveRun(c.db, { id: 270, itemId: amcId, startedAt: baseNow - 15 * hour });
	c.runtime.store.appendLocal({
		itemId: amcId,
		fields: {
			title: 'harness: auto-close agent sessions when their run ends',
			kind: 'task',
			status: 'in_progress',
			computer: 'dcnuc3',
			model: 'gemini-4-hydrogen:high',
			auto: t1,
			'note+': 'watchdog overdue: Run #270 ran past the 480 min cap'
		}
	});
	const t2 = seedLiveRun(c.db, { id: 272, itemId: waitId, startedAt: baseNow - 15 * hour });
	c.runtime.store.appendLocal({
		itemId: waitId,
		fields: {
			title: 'Task waiting on scheduled wait timer',
			kind: 'task',
			status: 'in_progress',
			computer: 'dcnuc3',
			model: 'gemini-4-hydrogen:high',
			remind_at: new Date(baseNow + 2 * hour).toISOString(),
			auto: t2
		}
	});
	return { amcId, waitId };
}

function seedN10yxv(c: WatchdogRuntimeCtx, setNow: (at: number) => void) {
	const n10Id = 'n10yxvmswk';
	const recentId = 'rec0001234';
	const t1 = seedLiveRun(c.db, { id: 271, itemId: n10Id, startedAt: baseNow - 15 * hour });
	setNow(baseNow - 14 * hour);
	c.runtime.store.appendLocal({
		itemId: n10Id,
		fields: {
			title: 'harness: tracker launches Claude Code cloud sessions',
			kind: 'task',
			status: 'in_progress',
			computer: 'dcnuc3',
			model: 'gemini-4-hydrogen:high',
			auto: t1,
			'note+': 'Shared check failed on dcnuc3 for 207f0518 (request c4addd58). Mode focused.'
		}
	});
	const t2 = seedLiveRun(c.db, {
		id: 273,
		itemId: recentId,
		effort: 'medium',
		startedAt: baseNow - 25 * minute
	});
	setNow(baseNow - 20 * minute);
	c.runtime.store.appendLocal({
		itemId: recentId,
		fields: {
			title: 'Recent failed shared check under 30 min',
			kind: 'task',
			status: 'in_progress',
			computer: 'dcnuc3',
			model: 'gemini-4-hydrogen:medium',
			auto: t2,
			'note+': 'Shared check failed on dcnuc3 for abc123 (request req-2). Mode focused.'
		}
	});
	return { n10Id, recentId };
}

test('recognizes Antigravity folder trust prompt and auto-escalates ha986a (2h trust prompt) to Neon medium', () =>
	withTempDir('struggle-ha986a-', async (root) => {
		const haId = 'ha986a1234';
		const pane = makeMockPane(haId, 628, {
			activity: baseNow - 2 * hour,
			createdAt: baseNow - 2 * hour,
			screen: agyTrustScreen,
			x: 0,
			y: 4
		});
		expect(new WatchdogPaneService().startupPrompt(pane)).toMatchObject({
			cli: 'gemini',
			kind: 'folder trust'
		});
		const ctx = await tickEscalation(root, (c, setPanes) => {
			const token = seedLiveRun(c.db, { id: 628, itemId: haId, startedAt: baseNow - 2 * hour });
			c.runtime.store.appendLocal({
				itemId: haId,
				fields: {
					title: 'fluora#158: apply known-word decisions',
					kind: 'task',
					status: 'in_progress',
					computer: 'dcnuc3',
					model: 'gemini-4-hydrogen:high',
					explicit_model: 'gemini-4-hydrogen:high',
					auto: token
				}
			});
			setPanes([pane]);
		});
		try {
			expect(ctx.stoppedRuns).toContain(628);
			const item = ctx.items.getStored(haId);
			const notes = item.notes_log.map((n) => n.text).join('\n');
			expect(notes).toContain('stopped:');
			expect(notes).toContain('gemini-4-neon:medium');
			expect(item.model).toBe('gemini-4-neon:medium');
			expect(item.launch_pick).toContain('gemini-4-neon');
			expect(ctx.runs.list({ itemId: haId }).find((r) => r.id === 628)?.state).toBe('finished');
		} finally {
			ctx.db.close();
		}
	}));

test('replays amc0km (15h idle without wait timer) -> escalates, while active wait timer suppresses escalation', () =>
	withTempDir('struggle-amc0km-', async (root) => {
		let ids!: ReturnType<typeof seedAmc0km>;
		const ctx = await tickEscalation(root, (c, setPanes) => {
			ids = seedAmc0km(c);
			setPanes([
				makeMockPane(ids.amcId, 270, {
					activity: baseNow - 15 * hour,
					createdAt: baseNow - 15 * hour
				}),
				makeMockPane(ids.waitId, 272, {
					activity: baseNow - 15 * hour,
					createdAt: baseNow - 15 * hour
				})
			]);
		});
		try {
			expect(ctx.stoppedRuns).toContain(270);
			expect(ctx.stoppedRuns).not.toContain(272);
			expect(ctx.items.getStored(ids.amcId).model).toBe('gemini-4-neon:medium');
			expect(ctx.items.getStored(ids.waitId).model).toBe('gemini-4-hydrogen:high');
		} finally {
			ctx.db.close();
		}
	}));

test('replays n10yxv (14h idle after failed shared check): retries same model first, then escalates if retry also fails', () =>
	withTempDir('struggle-n10yxv-', async (root) => {
		let ids!: ReturnType<typeof seedN10yxv>;
		const ctx = await tickEscalation(root, (c, setPanes, setNow) => {
			ids = seedN10yxv(c, setNow);
			setPanes([
				makeMockPane(ids.n10Id, 271, {
					activity: baseNow - 14 * hour,
					createdAt: baseNow - 15 * hour
				}),
				makeMockPane(ids.recentId, 273, {
					activity: baseNow - 20 * minute,
					createdAt: baseNow - 25 * minute
				})
			]);
		});
		try {
			expect(ctx.stoppedRuns).toContain(271);
			expect(ctx.stoppedRuns).not.toContain(273);
			const retried = ctx.items.getStored(ids.n10Id);
			expect(retried.model).toBe('gemini-4-hydrogen:high');
			expect(retried.notes_log.map((n) => n.text).join('\n')).toContain(
				'fix your own lint/type/test failures'
			);

			ctx.advance(40 * minute);
			const tRetry = seedLiveRun(ctx.db, {
				id: 280,
				itemId: ids.n10Id,
				attempt: 2,
				effort: 'high',
				startedAt: baseNow + 5 * minute
			});
			ctx.runtime.store.appendLocal({
				itemId: ids.n10Id,
				fields: {
					auto: tRetry,
					'note+': 'Shared check failed on dcnuc3 for 9999aaaa (request req-retry). Mode focused.'
				}
			});
			ctx.advance(35 * minute);
			ctx.setPanes([
				makeMockPane(ids.n10Id, 280, {
					activity: baseNow + 10 * minute,
					createdAt: baseNow + 5 * minute
				})
			]);
			await ctx.runtime.watchdog!.tick(new AbortController().signal);
			expect(ctx.stoppedRuns).toContain(280);
			expect(ctx.items.getStored(ids.n10Id).model).toBe('gemini-4-neon:medium');
		} finally {
			ctx.db.close();
		}
	}));
