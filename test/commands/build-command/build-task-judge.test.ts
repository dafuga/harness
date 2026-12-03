import { describe, expect, test } from 'vitest';
import { taskInputSchema } from '../../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type { BuildJudge } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

const box = { x: 0, y: 0, width: 80, height: 20 };
const judge: BuildJudge = {
	rows: 'output/build-plans/HubListsPage/run-test/part-rows.json',
	hash: 'ab12'.repeat(16),
	out: '/builds/part-tester/HubListsPage/run-test'
};
const pill = [
	{ id: 'e9', kind: 'text' as const, value: 'Open', box, data: ['Open lists'] },
	{ id: 'e9', kind: 'control' as const, role: 'link', value: 'Open', box }
];

/** A build whose plan holds a design tree: the judge port fixes rows, the source port reads them. */
function judged(named: string[], outcome = {}) {
	const plan = buildPlanFixture();
	const fixed: BuildRows = {
		parts: named.map((part) => ({ part, rows: part === 'Pill' ? pill : [] })),
		page: []
	};
	const fake = fakePorts(outcome);
	const landed = fake.ports.source;
	const fixes: string[] = [];
	fake.ports.judge = async (asked) => (fixes.push(asked.name), judge);
	fake.ports.source = async (path) => (path === judge.rows ? JSON.stringify(fixed) : landed(path));
	fake.ports.verdict = async (_judge, part) => `verdict on ${part.component}`;
	// The fake registers modules by component name; the queue wants a lower-case unit id.
	const task = (id: string) =>
		taskInputSchema.parse({
			...fake.added.find((input) => String(input.id).endsWith(id)),
			module: 'hub.part'
		});
	const run = (receipt = receiptFixture()) =>
		runTaskBuild(receipt, plan, fake.ports, async () => undefined);
	return { fake, fixes, task, run };
}

const everyPart = [...buildPlanFixture().main, ...buildPlanFixture().shared].map(
	(part) => part.name
);

describe('a build with a design tree has one judge, fixed before any worker starts', () => {
	test('the rows are fixed once, recorded with their hash, and kept when the build continues', async () => {
		const { fake, fixes, run } = judged(everyPart);
		const receipt = await run();
		expect(fixes).toEqual(['HubListsPage']);
		expect(receipt.taskBuild!.judge).toEqual(judge);
		expect(
			fake.calls.indexOf('register Pill,ListRow,HubListsHeader,HubListsListsTable,HubListsPage')
		).toBe(1);
		await run(receipt);
		expect(fixes).toEqual(['HubListsPage']);
	});

	test('a part task carries its rows in the brief and the contract, and is checked by the tester', async () => {
		const { task, run } = judged(everyPart);
		await run();
		const input = task('-pill');
		expect(input.instructions).toContain('Contract rows, fixed by the build before you started');
		expect(input.instructions).toContain('- e9 text "Open"\n- e9 link "Open"');
		expect(input.instructions).toContain(
			'<script module lang="ts">export const example = { ... };</script>'
		);
		expect(input.instructions).toContain('only the shared tester lets the part pass');
		expect(input.wantedContract.inputs.slice(1)).toMatchObject([
			{ name: 'row e9 text', type: 'visible text', required: true, examples: ['Open'] },
			{ name: 'row e9 control', type: 'link control', examples: ['Open'] }
		]);
		expect(input.wantedContract.inputs[1].description).toContain('Plan data: Open lists.');
		expect(input.check?.argv).toEqual([
			...['bun', 'run'],
			'src/commands/development-tooling/build-command/part-tester/partTesterCheck.ts',
			...['--part', 'Pill', '--kind', 'component'],
			...['--target', 'packages/hub/src/components/shared-primitives/Pill.svelte'],
			...['--test', 'packages/hub/test/components/shared-primitives/pill.test.ts'],
			...['--rows', judge.rows, '--hash', judge.hash],
			...['--out', judge.out, '--stem', 'shared-1']
		]);
	});
});

describe('what the judge tells the worker and the receipt', () => {
	test('the crop is named as a path inside the task folder, and searching the disk is forbidden', async () => {
		const { task, run } = judged(everyPart);
		await run();
		const brief = task('-pill').instructions;
		expect(brief).toContain(
			"Design crop: output/build-plans/HubListsPage/run-test/shared-1.png\nThis path is relative to your task's working folder, where the file is committed"
		);
		expect(brief).toContain('never search the disk outside it');
		expect(task('-hub-lists-page').instructions).toContain('a page without props needs none');
	});

	test('the tester row is the shared tester speaking, with the hash it judged by', async () => {
		const { run } = judged(everyPart, { checkPassed: false });
		const receipt = await run();
		const rows = receipt.taskBuild!.parts[0].stages.filter((row) => row.stage === 'tester');
		expect(rows.map((row) => [row.actor, row.result, row.cause])).toEqual([
			['harness part tester', 'fail', 'code'],
			['harness part tester', 'fail', 'contract']
		]);
		expect(rows[0].detail).toBe(`judge ${judge.hash}: verdict on Pill`);
	});

	test('a part the fixed rows do not name is not queued: no worker runs without its rows', async () => {
		const { fake, run } = judged(everyPart.filter((name) => name !== 'Pill'));
		const receipt = await run();
		expect(receipt.taskBuild!.parts[0].stages).toMatchObject([
			{ stage: 'contracts', result: 'fail', detail: expect.stringContaining('name no part "Pill"') }
		]);
		expect(fake.calls.filter((call) => call.startsWith('work')).join()).not.toContain('hub.Pill');
	});
});
