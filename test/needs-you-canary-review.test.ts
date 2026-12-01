import { describe, expect, test } from 'vitest';
import type { CanaryItem } from '../scripts/needs-you-canary/canary.types';
import { runCanary } from '../scripts/needs-you-canary/runCanary';
import { canaryOptions, canaryTracker } from './support/needsYouCanaryWorld';

/**
 * A Tracker that holds every new canary ask for Chief of Staff. The draft is on no item field until
 * it is released, `releaseAfter` after the alert. As in the real review rules, `unflag` drops a held
 * draft and `done` alone does not.
 */
function reviewed(releaseAfter: number, held = 'awaiting Chief of Staff review') {
	const world = canaryTracker();
	const release = world.add('PROD DEPLOY sample release');
	const drafts = new Map<string, { flag: string[]; due: number }>();
	const alerts: string[][] = [];
	let time = 0;
	const options = canaryOptions(world, { release });
	const clock = options.clock;
	options.clock = {
		now: clock.now,
		wait: async (ms) => {
			await clock.wait(ms);
			time += ms;
			for (const [id, draft] of drafts) {
				if (time < draft.due) continue;
				drafts.delete(id);
				await world.tracker(draft.flag);
			}
		}
	};
	options.tracker = async (args) => {
		const [verb, id = ''] = args;
		if (verb === 'alert') {
			alerts.push(args);
			drafts.get(id)!.due = time + releaseAfter;
			return { id };
		}
		const holds = verb === 'flag' && id !== release;
		if (holds) drafts.set(id, { flag: args, due: Number.POSITIVE_INFINITY });
		if (verb === 'unflag') drafts.delete(id);
		const item: CanaryItem = await world.tracker(holds ? ['show', id] : args);
		return drafts.has(id) ? { ...item, review_status: held } : item;
	};
	return { world, options, alerts, drafts, elapsed: () => time };
}

describe('needs-you release canary under Chief of Staff review', () => {
	test('alerts Chief of Staff and starts the web wait only after the release', async () => {
		const { world, options, alerts } = reviewed(5 * 60_000);
		const report = await runCanary(options);
		expect(report.results[0]).toMatchObject({ surface: 'web', state: 'passed' });
		expect(alerts).toHaveLength(1);
		const [ask] = world.asked();
		expect(alerts[0]?.[1]).toBe(ask?.id);
		expect(alerts[0]?.[2]).toMatch(/^Release canary \[canary-[a-z0-9-]+\].*release/);
		expect(ask).toMatchObject({ status: 'done', answered_by: 'Daniel via Hub' });
	});

	test.each([
		['never releases', 'awaiting Chief of Staff review', 'did not release', 600_000],
		['holds it overnight', 'held until 08:00 Lisbon', 'held until 08:00 Lisbon', 0]
	])('is not seen when Chief of Staff %s', async (_name, held, reason, waited) => {
		const { world, options, drafts, elapsed } = reviewed(Number.POSITIVE_INFINITY, held);
		const report = await runCanary(options);
		expect(report.results[0]).toMatchObject({ surface: 'web', state: 'not-seen' });
		expect(report.results[0]?.detail).toContain(reason);
		expect(elapsed()).toBe(waited);
		for (const ask of world.asked()) expect(ask).toMatchObject({ status: 'done' });
		expect(drafts.size).toBe(0);
	});
});
