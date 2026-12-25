import { setImmediate as turn } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { chooseBlamed } from '../src/workflows/factory-line/modules/chooseBlamed';
import { chooseKept } from '../src/workflows/factory-line/modules/chooseKept';
import { planWaves } from '../src/workflows/factory-line/modules/planWaves';
import { runWaves } from '../src/workflows/factory-line/modules/runWaves';

const needs = { shell: [], list: ['shell'], card: ['shell'], page: ['list', 'card'] };
const names = Object.keys(needs) as (keyof typeof needs)[];
const items = names.map((id) => ({ id, dependsOn: needs[id], promise: `promise-${id}` }));
const plan = planWaves({ maxItems: 128, outside: 'refuse' });
const keep = chooseKept({ rerunDependents: false });
const blame = chooseBlamed({ maxRounds: 2, maxBlamed: 10 });

/** A small factory: it only connects the four modules, as a real builder does. */
function factory() {
	const disk = new Map<string, { id: string; status: string; promise: string; result: string }>();
	const built: string[] = [];
	const broken = new Set<string>();
	let busy = 0;
	let most = 0;
	const build = async (ids: string[], stopAfter = Infinity) => {
		const all = plan(items);
		if (!all.ok) throw new Error(all.reason);
		const waves = all.waves.map((wave) => wave.filter((id) => ids.includes(id)));
		const stop = new AbortController();
		return runWaves({ atOnce: 2, onFailure: 'finish-wave', waitForSlotsMs: 0 })({
			waves,
			slots: () => 5,
			signal: stop.signal,
			run: async (id) => {
				most = Math.max(most, ++busy);
				await turn();
				busy -= 1;
				built.push(id);
				if (built.length >= stopAfter) stop.abort();
				return broken.has(id) ? { status: 'failed', reason: `${id} is red` } : { status: 'passed' };
			},
			save: ({ id, status }) =>
				void disk.set(id, { id, status, promise: `promise-${id}`, result: `built-${id}` })
		});
	};
	const choose = () =>
		keep(items, [...disk.values()], (id) => (disk.has(id) ? `built-${id}` : null));
	return { build, choose, built, broken, disk, most: () => most };
}

describe('the four modules together', () => {
	it('stops after the first wave, resumes without building it again', async () => {
		const { build, choose, built, most } = factory();
		expect(await build(names, 1)).toMatchObject({
			stoppedBy: 'cancelled',
			notStarted: ['card', 'list', 'page']
		});
		const { keep: kept, run } = await choose();
		expect(kept).toEqual(['shell']);
		// The rest was never started, so it has no record: new, not failed.
		expect(run.map(({ why }) => why)).toEqual(['new', 'new', 'new']);
		expect((await build(run.map(({ id }) => id))).stoppedBy).toBeUndefined();
		expect(built).toEqual(['shell', 'card', 'list', 'page']);
		expect(most()).toBe(2);
	});

	it('sends one blamed item back once and builds only that one again', async () => {
		const { build, choose, built, broken, disk } = factory();
		await build(names);
		built.length = 0;
		const results = names.map((id) => ({ id, status: 'passed' as const }));
		const findings = [{ id: 'card', blocking: true, text: 'Title is cut off' }];
		const first = blame({ results, findings, round: 1, items });
		expect(first).toEqual({
			action: 'again',
			items: [{ id: 'card', reasons: ['Title is cut off'] }],
			recheck: ['page']
		});
		disk.set('card', { ...disk.get('card')!, status: 'failed' });
		const { run, recheck } = await choose();
		expect([run, recheck]).toEqual([[{ id: 'card', why: 'failed' }], ['page']]);
		await build(run.map(({ id }) => id));
		expect(built).toEqual(['card']);
		expect(blame({ results, findings: [], round: 2, items })).toEqual({ action: 'done' });
		expect(blame({ results, findings, round: 2, items })).toEqual({
			action: 'stop',
			reason: 'rounds-used',
			items: ['card']
		});
		broken.add('shell');
		expect(await build(names)).toMatchObject({
			results: [{ id: 'shell', reason: 'shell is red' }],
			stoppedBy: 'failure'
		});
	});
});

describe('edges', () => {
	it('a chain of same-path writers becomes one wave each', () => {
		const same = ['c', 'a', 'b'].map((id) => ({ id, dependsOn: [], writes: ['x/y.css'] }));
		expect(plan(same)).toMatchObject({ waves: [['a'], ['b'], ['c']] });
	});
	it('a circle far from the start is still refused', () => {
		const more = [...items, { id: 'x', dependsOn: ['y'] }, { id: 'y', dependsOn: ['x', 'page'] }];
		expect(plan(more)).toEqual({ ok: false, reason: 'cycle', ids: ['x', 'y'] });
	});
	it('a double record counts as a changed promise for what needs it', async () => {
		const record = (id: string) => ({ id, status: 'passed', promise: `promise-${id}`, result: id });
		const records = [...names, 'shell' as const].map(record);
		expect((await keep(items, records, (id) => id)).run).toEqual([
			{ id: 'shell', why: 'not-finished' },
			{ id: 'list', why: 'needs-changed-item' },
			{ id: 'card', why: 'needs-changed-item' },
			{ id: 'page', why: 'needs-changed-item' }
		]);
	});
});
