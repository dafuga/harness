import { expect, test } from 'vitest';
import {
	refineMeasure,
	type runDesignUnits
} from '../src/commands/development-tooling/factory-command/UIRefineFactory/refineMeasure';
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
	const reused = [{ id: ids[0]!, match: 97, designPassed: true }];
	const { cases } = await measure([], commit, ['PlansPage'], reused).result;
	expect(cases.find((entry) => entry.id === ids[0])).toMatchObject({ match: 97, passed: true });
});
