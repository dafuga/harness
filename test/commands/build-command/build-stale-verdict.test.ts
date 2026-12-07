import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { turnsLeft } from '../../../src/commands/development-tooling/build-command/buildRetry';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type {
	BuildJudge,
	WorkerOutcome
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { createTempDirectory } from '../../support/temporary';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

const judge: BuildJudge = {
	rows: 'output/build-plans/HubListsPage/run-test/part-rows.json',
	hash: 'ab12'.repeat(16),
	out: '/builds/part-tester/HubListsPage/run-test'
};
/** What an earlier build of the same plan run left in the tester's folder for the Pill. */
const earlier =
	'shared-1.png expected a border rgb(214,196,138) (yellow) on all four sides; seen a border rgb(205,198,162) (grey tinted yellow) on all four sides';
const own = 'shared-1.png expected the label "Open"; seen no text';

/**
 * A build of the Pill alone, in a tree where an earlier build of the same plan run was judged:
 * the tester's folder is named by the plan run, so that build's verdict on the Pill lies in it.
 * `judged` is the verdict the worker's own check leaves, when its turn reaches the tester.
 */
function buildAfterAnEarlierOne(outcome: Partial<WorkerOutcome>, judged?: string) {
	const plan = buildPlanFixture();
	const names = [...plan.main, ...plan.shared].map((part) => part.name);
	const fixed: BuildRows = { parts: names.map((part) => ({ part, rows: [] })), page: [] };
	const fake = fakePorts(outcome);
	const { source: landed, work } = fake.ports;
	const folder = new Map([['Pill', earlier]]);
	fake.ports.judge = async () => judge;
	fake.ports.source = async (path) => (path === judge.rows ? JSON.stringify(fixed) : landed(path));
	fake.ports.verdict = async (_judge, part) => folder.get(part.component);
	fake.ports.forget = async (_judge, part) => void folder.delete(part.component);
	fake.ports.work = async (...asked) => {
		if (judged) folder.set('Pill', judged);
		return work(...asked);
	};
	const receipt = receiptFixture(plan, { parts: 'Pill' });
	const run = async () =>
		(await runTaskBuild(receipt, plan, fake.ports, async () => undefined)).taskBuild!.parts[0];
	return { fake, run };
}

describe('a verdict an earlier build left in the tester folder', () => {
	test('is not the failure of a part whose worker never ran', async () => {
		// Build fdw0vftmyd, part "Request summary" (crop main-0): the worker claimed no task and
		// took no model turn, yet the build read a verdict cached 40 minutes before by an earlier
		// build of the same plan run, and handed the part over as failed by the tester.
		const idle = { status: 'idle', checkpoint: undefined, model: undefined, turns: 0 };
		const { fake, run } = buildAfterAnEarlierOne({ ...idle, costUsd: 0, checkPassed: false });
		const pill = await run();
		expect(pill.stages.map((row) => [row.stage, row.result, row.detail])).toEqual([
			['contracts', 'pass', expect.any(String)],
			['code', 'fail', 'worker idle: no result'],
			['code', 'fail', 'worker idle: no result'],
			['code', 'fail', 'worker idle: no result']
		]);
		// No turn was judged: the part still has its whole ladder after its free infra retries.
		expect(turnsLeft(pill)).toBe(3);
		expect(fake.calls.filter((call) => call.startsWith('work'))).toHaveLength(3);
	});

	test('is not the verdict of a worker whose turns never reached the tester', async () => {
		const failed = { status: 'failed', error: 'Task CLI interrupted.', checkPassed: false };
		const { run } = buildAfterAnEarlierOne({ ...failed, turns: 1 });
		const pill = await run();
		expect(pill.stages.filter((row) => row.stage === 'tester')).toEqual([]);
		expect(pill.stages.at(-1)).toMatchObject({ stage: 'code', result: 'fail', turns: 1 });
	});

	test('gives way to the verdict this build’s own worker turn leaves', async () => {
		const failed = { status: 'failed', error: 'Declared task check failed after 1 round.' };
		const { run } = buildAfterAnEarlierOne({ ...failed, checkPassed: false, turns: 1 }, own);
		const pill = await run();
		const said = pill.stages.filter((row) => row.stage === 'tester').map((row) => row.detail);
		// Each of the ladder's three steps left the same verdict, and no stale one.
		expect(said).toEqual(Array(3).fill(`judge ${judge.hash}: ${own}`));
	});
});

describe('the live build', () => {
	test('drops the report file of the part about to be built, and of no other part', async () => {
		const out = await createTempDirectory('build-verdict-');
		try {
			const failure = { row: 'shared-1.png', check: 'picture', viewport: '1440x960' };
			const failures = [{ ...failure, expected: 'a yellow border', seen: 'a grey border' }];
			const report = JSON.stringify({ verdict: 'fail', rows: 3, failures, notes: [] });
			const [pill, row] = receiptFixture().taskBuild!.parts;
			// A part's report is named as its crop is; a part without a crop, as its component.
			await writeFile(join(out, 'shared-1.json'), report);
			await writeFile(join(out, `${row.component}.json`), report);
			const live = { ...judge, out };
			const ports = taskBuildPorts(out, 'zv81my49pj');
			expect(await ports.verdict(live, pill)).toContain('expected a yellow border');
			await ports.forget(live, pill);
			expect(await ports.verdict(live, pill)).toBeUndefined();
			expect(await ports.verdict(live, row)).toContain('expected a yellow border');
		} finally {
			await rm(out, { recursive: true, force: true });
		}
	});
});
