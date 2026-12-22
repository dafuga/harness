import { expect, test, vi } from 'vitest';
import { z } from 'zod';
import type { FactoryRunOptions } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import {
	refinePage,
	withinTime
} from '../src/commands/development-tooling/factory-command/UIRefineFactory/refineRun';
import { partWaves } from '../src/commands/development-tooling/factory-command/UIRefineFactory/partWaves';
import {
	changedParts,
	joinHistories,
	scoresOf
} from '../src/commands/development-tooling/factory-command/UIRefineFactory/refineScores';
import {
	undoneRound,
	undoneText
} from '../src/commands/development-tooling/factory-command/UIRefineFactory/undoneRounds';
import type { RefineDeps } from '../src/commands/development-tooling/factory-command/UIRefineFactory/refineRun.types';

type Reply = {
	outputs?: Record<string, unknown>;
	error?: string;
	costUsd?: number;
	tookMs?: number;
};
const request = {
	page: 'PlansPage',
	parts: ['PlansPage'],
	item: 'a1',
	worktree: '/tmp/w',
	commit: 'c0'
};
const result = (commit: string, action: string, history: unknown[] = []) => ({
	'round-result': { best: { commit }, history },
	decision: { action, reason: action + ' now' }
});

function factory(replies: Reply[]) {
	const runs: FactoryRunOptions[] = [];
	let clock = 0;
	const restore = vi.fn(() => Promise.resolve());
	const deps: RefineDeps = {
		restore,
		now: () => clock,
		runFactory: async (name, options) => {
			expect(name).toBe('UIRefineFactory');
			runs.push(options);
			const { outputs = {}, error, costUsd = 0, tookMs = 1000 } = replies[runs.length - 1];
			clock += tookMs;
			options.onStepOutput?.('step', outputs);
			return {
				name,
				flow: options.flow!,
				mode: 'live',
				status: error ? 'failed' : 'passed',
				steps: error
					? [
							{
								stepId: 'propose-edits',
								status: 'failed',
								attempts: 1,
								costUsd,
								outputs: [],
								error
							}
						]
					: [],
				costUsd,
				paidCalls: 0,
				modelCalls: 0,
				actions: [],
				receiptPath: ''
			};
		}
	};
	return { runs, deps, restore };
}

test('rounds repeat until the factory lands the page, with cost and time carried along', async () => {
	const { runs, deps } = factory([
		{ outputs: result('c0', 'again') },
		{ outputs: result('c1', 'again', ['r1']), costUsd: 0.25 },
		{ outputs: result('c2', 'land', ['r1', 'r2']), costUsd: 0.5 },
		{ outputs: { outcome: { landed: true } } }
	]);
	expect(await refinePage(request, deps)).toEqual({
		status: 'landed',
		reason: 'land now',
		bestCommit: 'c2',
		rounds: 2,
		costUsd: 0.75,
		elapsedMs: 4000,
		cases: [],
		changedParts: [],
		outcome: { landed: true }
	});
	expect(runs.map((run) => run.flow)).toEqual(['verify', 'round', 'round', 'settle']);
	expect(runs[2]).toMatchObject({
		budgetUsd: 1.75,
		inputs: {
			round: 2,
			best: { commit: 'c1' },
			history: ['r1'],
			'spent-usd': 0.25,
			'elapsed-ms': 2000,
			'max-usd': 2,
			'max-minutes': 10
		}
	});
	expect(runs[3].inputs).toMatchObject({
		decision: 'land: land now',
		best: { commit: 'c2' }
	});
});

test('a page that already passes makes no refine round', async () => {
	const { runs, deps } = factory([
		{ outputs: result('c0', 'land') },
		{ outputs: { outcome: { landed: true } } }
	]);
	expect(await refinePage(request, deps)).toMatchObject({
		status: 'landed',
		rounds: 0,
		costUsd: 0
	});
	expect(runs.map((run) => run.flow)).toEqual(['verify', 'settle']);
});

test.each(['PAGE_CAP_REACHED: time', 'E_BUDGET_CAP: 2 dollars'])(
	'%s sends the best version to review',
	async (error) => {
		const { runs, deps, restore } = factory([
			{ outputs: result('c0', 'again') },
			{ error, costUsd: 1 },
			{ outputs: { outcome: { landed: false } } }
		]);
		expect(await refinePage(request, deps)).toMatchObject({
			status: 'review',
			reason: 'A cap was reached at propose-edits: ' + error,
			bestCommit: 'c0',
			costUsd: 1
		});
		expect(runs[2].inputs).toMatchObject({
			decision: 'review: A cap was reached at propose-edits: ' + error,
			best: { commit: 'c0' }
		});
		expect(restore).toHaveBeenCalledWith('', { worktree: '/tmp/w', commit: 'c0' });
	}
);

test('any other failure stops with its name and never publishes', async () => {
	const model = factory([{ outputs: result('c0', 'again') }, { error: 'E_MODEL_EXEC: no answer' }]);
	expect(await refinePage(request, model.deps)).toMatchObject({
		status: 'stopped',
		reason: 'propose-edits: E_MODEL_EXEC: no answer',
		bestCommit: 'c0'
	});
	const measuring = factory([{ error: 'MEASUREMENT_FAILED' }]);
	expect(await refinePage(request, measuring.deps)).toMatchObject({
		status: 'stopped',
		bestCommit: null
	});
	expect(measuring.runs).toHaveLength(1);
});

test('a landing that is refused ends in review', async () => {
	const { deps } = factory([
		{ outputs: result('c0', 'land') },
		{ outputs: { outcome: { landed: false } } }
	]);
	expect(await refinePage(request, deps)).toMatchObject({ status: 'review', bestCommit: 'c0' });
});

test('a model call stops when the time is up, and none starts after that', async () => {
	const call = {
		stepId: 'x',
		model: 'm',
		effort: 'low',
		prompt: '',
		schema: z.unknown(),
		maxBudgetUsd: 0
	};
	const answer = { model: 'm', costUsd: 0, data: 1 };
	const caller = vi.fn(() => Promise.resolve(answer));
	expect(await withinTime(caller, () => 60_000)(call)).toBe(answer);
	await expect(withinTime(caller, () => 0)(call)).rejects.toThrow('PAGE_CAP_REACHED');
	expect(caller).toHaveBeenCalledTimes(1);
	const endless = () => new Promise<never>(() => undefined);
	await expect(withinTime(endless, () => 5)(call)).rejects.toThrow('PAGE_CAP_REACHED');
});

test('a capture cut off by the time cap sends the best version to review', async () => {
	const { deps } = factory([
		{ outputs: result('c0', 'again') },
		{ error: 'MEASUREMENT_FAILED', tookMs: 600_000 },
		{ outputs: { outcome: { landed: false } } }
	]);
	expect(await refinePage(request, deps)).toMatchObject({ status: 'review', bestCommit: 'c0' });
});

test('small parts go first, and a page lands only after everything is measured once more', async () => {
	const waves = [['ListRow'], ['PlansPage']];
	const land = (commit: string) => ({ outputs: result(commit, 'land') });
	const again = { outputs: result('c0', 'again') };
	const passed = factory([
		again,
		land('c1'),
		land('c1'),
		land('c1'),
		{ outputs: { outcome: { landed: true } } }
	]);
	const parts = ['PlansPage', 'ListRow'];
	expect(await refinePage({ ...request, parts, waves }, passed.deps)).toMatchObject({
		status: 'landed',
		rounds: 1,
		bestCommit: 'c1'
	});
	expect(passed.runs.map(({ flow, inputs }) => [flow, inputs?.parts, inputs?.commit])).toEqual([
		['verify', ['ListRow'], 'c0'],
		['round', ['ListRow'], 'c0'],
		['verify', ['PlansPage'], 'c1'],
		['verify', parts, 'c1'],
		['settle', parts, 'c0']
	]);
	const worse = factory([
		land('c0'),
		land('c0'),
		again,
		{ outputs: { outcome: { landed: false } } }
	]);
	expect(await refinePage({ ...request, parts, waves }, worse.deps)).toMatchObject({
		status: 'review'
	});
	expect(worse.runs[3].inputs).toMatchObject({ decision: 'review: again now' });
	const failed = factory([
		{ outputs: result('c0', 'review') },
		land('c0'),
		{ outputs: { outcome: { landed: false } } }
	]);
	expect(await refinePage({ ...request, parts, waves }, failed.deps)).toMatchObject({
		status: 'review',
		reason: 'review now'
	});
	expect(failed.runs.map((run) => run.flow)).toEqual(['verify', 'verify', 'settle']);
});

test('the waves follow what the components really draw', () => {
	const waves = partWaves(process.cwd(), 'SettingsPage', [
		'SettingsPage',
		'ListGroup',
		'ListRow',
		'StatusLabel'
	]);
	expect(waves.at(-1)).toEqual(['SettingsPage']);
	const at = (part: string) => waves.findIndex((wave) => wave.includes(part));
	expect(waves.flat().sort()).toEqual(['ListGroup', 'ListRow', 'SettingsPage', 'StatusLabel']);
	expect(at('ListRow')).toBeLessThan(at('SettingsPage'));
});

test('the scores of waves are joined over all pictures, not taken from two different ones', () => {
	const entry = (round: number, average: number, kept: boolean, part: string) => ({
		...{ round, average, kept, parts: [part] }
	});
	const small = {
		history: [entry(0, 50, true, 'ListRow'), entry(1, 60, true, 'ListRow')],
		cases: [1, 2, 3]
	};
	const page = {
		history: [entry(0, 90, true, 'PlansPage'), entry(1, 80, false, 'PlansPage')],
		cases: [1]
	};
	const joined = joinHistories([small, page]);
	expect(joined.map(({ average }: any) => average)).toEqual([60, 60, 80, 67.5]);
	expect(changedParts(joined)).toEqual(['ListRow']);
	const score = {
		part: 'A',
		state: 'empty',
		viewport: 'phone',
		match: 91,
		target: 90,
		passed: true,
		error: null
	};
	expect(scoresOf([{ ...score, picture: '/tmp/x.png' }, { part: 'B' }])).toEqual([score]);
});

test('the next call hears which pictures an undone round made worse and better', () => {
	const shot = (id: string, match: number) => ({ id, match, target: 90, passed: match >= 90 });
	const best = {
		cases: [shot('loading-desktop', 94), shot('loading-tablet', 82), shot('empty', 97)]
	};
	const edit = { condition: '', selector: '.skel', property: 'gap', after: 'var(--hx-space-12)' };
	const outputs = {
		'round-result': { kept: false },
		candidate: { edits: [edit] },
		measurements: {
			cases: [shot('loading-desktop', 88), shot('loading-tablet', 89), shot('empty', 97)]
		}
	};
	const why = undoneRound(3, outputs, best)!;
	expect(why).toBe(
		'Round 3 was undone. Its edits: .skel { gap: var(--hx-space-12) }. It pushed these under their target: loading-desktop 94 -> 88. It made these better: loading-tablet 82 -> 89.'
	);
	expect(undoneText([why])).toContain(why);
	expect(undoneText([])).toBe('');
	expect(undoneRound(3, { ...outputs, 'round-result': { kept: true } }, best)).toBeUndefined();
	expect(undoneRound(3, { ...outputs, measurements: best }, best)).toContain(
		'It changed no score.'
	);
});
