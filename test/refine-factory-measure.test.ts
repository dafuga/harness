import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';
import {
	refineMeasure,
	runDesignUnits
} from '../src/commands/development-tooling/factory-command/UIRefineFactory/refineMeasure';
import { buildTiming } from '../src/utils/development-tooling/buildTiming';
import { unitJobs } from '../scripts/shared-checks/checkUnitJobs';

const commit = 'a'.repeat(40);
const ids = unitJobs(process.cwd()).flatMap((job) =>
	job.shot?.part === 'PlansPage' ? [job.id] : []
);
type Rows = Awaited<ReturnType<typeof runDesignUnits>>['rows'];

function measure(rows: Rows, head = commit, parts = ['PlansPage'], reused: Rows = []) {
	const calls: unknown[][] = [];
	const run: typeof runDesignUnits = async (...args) => {
		calls.push(args);
		return { head, elapsedMs: 12.6, rows, reused };
	};
	const request = { worktree: process.cwd(), commit, parts, timeoutMs: 60_000 };
	return { calls, result: refineMeasure('', request, run) };
}

test('each case keeps its score, target and error', async () => {
	const [passed, below, approval, broken, unscored, missing] = ids;
	expect(missing).toBeDefined();
	const { calls, result } = measure([
		{ id: passed, match: 95, designPassed: true },
		{ id: below, match: 81.5, designPassed: false, error: 'Prototype target not reached' },
		{ id: approval, match: 93, designPassed: true, error: 'Build reference requires approval' },
		{ id: broken, match: 96, designPassed: true, error: 'Browser error: x' },
		{ id: unscored, designPassed: true }
	]);
	const measured = await result;
	expect(calls).toEqual([[process.cwd(), commit, ids, 60_000]]);
	expect(measured).toMatchObject({ commit, elapsedMs: 13 });
	const byId = new Map(measured.cases.map((entry) => [entry.id, entry]));
	const target = byId.get(passed)!.target;
	expect(target).toBeGreaterThanOrEqual(90);
	expect(byId.get(passed)).toMatchObject({
		part: 'PlansPage',
		match: 95,
		passed: true,
		error: null
	});
	expect(byId.get(below)).toMatchObject({ match: 81.5, passed: false, error: null });
	expect(byId.get(approval)).toMatchObject({ passed: true, needsApproval: true, error: null });
	expect(byId.get(broken)).toMatchObject({ passed: false, error: 'Browser error: x' });
	expect(byId.get(unscored)).toMatchObject({ match: null, passed: false, error: 'No score' });
	expect(byId.get(missing)).toMatchObject({ match: null, passed: false, error: 'Not measured' });
});

test('results of another commit and parts without pictures are refused', async () => {
	await expect(measure([], 'b'.repeat(40)).result).rejects.toThrow('another commit');
	const unknown = measure([], commit, ['PlansPage', 'NoSuchPage']);
	await expect(unknown.result).rejects.toThrow('No pictures to measure for NoSuchPage');
	expect(unknown.calls).toEqual([]);
});

test('a picture the engine reused counts like a new one', async () => {
	const reused = [{ id: ids[0], match: 97, designPassed: true }];
	const { cases } = await measure([], commit, ['PlansPage'], reused).result;
	expect(cases.find((entry) => entry.id === ids[0])).toMatchObject({ match: 97, passed: true });
});

test('a state the prototype does not have is no case, unless it failed or was scored', async () => {
	const gap = { kind: 'not-in-prototype', reason: 'The prototype has no picture of this state' };
	const [none, failed, scored] = ids;
	const { cases } = await measure([
		{ id: none, gap },
		{ id: failed, gap, error: 'This state lost its picture' },
		{ id: scored, gap, match: 88, designPassed: false }
	]).result;
	const byId = new Map(cases.map((entry) => [entry.id, entry]));
	expect(byId.has(none)).toBe(false);
	expect(byId.get(failed)).toMatchObject({ passed: false, error: 'This state lost its picture' });
	expect(byId.get(scored)).toMatchObject({ match: 88, passed: false });
	expect(cases).toHaveLength(ids.length - 1);
});

// The engine checks its flags before the names, so this error proves that it takes the flags.
test('the real engine accepts how pictures are asked for', async () => {
	const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
	const asked = runDesignUnits(process.cwd(), head, ['no-such-unit'], 60_000);
	await expect(asked).rejects.toThrow('Unknown units: no-such-unit');
}, 70_000);

test('the time of previews and pictures is told apart', async () => {
	const run: typeof runDesignUnits = async () => {
		await new Promise((done) => setTimeout(done, 30));
		return {
			head: commit,
			elapsedMs: 30,
			stages: { previewMs: 10, picturesMs: 15 },
			rows: [],
			reused: []
		};
	};
	const request = { worktree: process.cwd(), commit, parts: ['PlansPage'], timeoutMs: 60_000 };
	const { timing } = await buildTiming('PlansPage', () => refineMeasure('', request, run));
	expect(timing.events).toMatchObject([
		{ phase: 'pool', part: 'preview', elapsedMs: 10 },
		{ phase: 'capture', part: 'pictures', elapsedMs: 15 }
	]);
});
