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

const at = (y: number) => ({ ...box, y });
/** The design draws the Header between the Lists table's title and its first row. */
const slots: Record<string, object> = {
	'Lists table': {
		rows: [
			{ id: 'e20', kind: 'text', value: 'Lists', box: at(0) },
			{ id: 'e30', kind: 'control', role: 'link', value: 'Groceries', box: at(100) }
		],
		slots: [{ part: 'Header', prop: 'header', box: at(40) }]
	},
	// The Header's crop is the whole of a part built on it: it is that part's frame.
	Header: { slots: [{ part: 'HubListsPage, Lists table', prop: 'children', box, frame: true }] },
	HubListsPage: {
		passes: [
			{ into: 'Lists table', part: 'Header', prop: 'header' },
			{ into: 'Header', part: 'HubListsPage', prop: 'children', frame: true }
		]
	}
};

/** A build whose plan holds a design tree: the judge port fixes rows, the source port reads them. */
function judged(named: string[], outcome = {}) {
	const plan = buildPlanFixture();
	const fixed: BuildRows = {
		parts: named.map((part) => ({ part, rows: part === 'Pill' ? pill : [], ...slots[part] })),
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

	test('the tester is told which built parts a part must be made from', async () => {
		const { task, run } = judged(everyPart);
		await run();
		const pill = 'packages/hub/src/components/shared-primitives/Pill.svelte';
		const row = task('-list-row');
		expect(row.check?.argv.slice(-2)).toEqual(['--uses', pill]);
		expect(row.instructions).toContain(
			`Import each of these files and render it where the design draws it; do not draw one again inline.\n- Pill: ${pill}`
		);
		expect(task('-pill').check?.argv).not.toContain('--uses');
		expect(task('-pill').instructions).toContain('Composes: none');
	});
});

describe('a part the design draws inside another part that does not compose it', () => {
	test('the surrounding part is told to take it as a snippet prop and where to render it', async () => {
		const { task, run } = judged(everyPart);
		await run();
		const input = task('-lists-table');
		expect(input.instructions).toContain(
			'Slot: the design draws Header inside this part, below text "Lists" (e20) and above link "Groceries" (e30), but this part does not build it.'
		);
		expect(input.instructions).toContain('optional snippet prop `header` (`header?: Snippet`');
		expect(input.instructions).toContain('{@render header?.()}');
		expect(input.instructions).toContain('Leave it out of the example props');
		expect(input.wantedContract.inputs.at(-1)).toMatchObject({
			name: 'slot header',
			type: 'Snippet',
			required: false,
			description: expect.stringContaining('Header')
		});
		expect(task('-pill').instructions).not.toContain('Slot');
	});

	test('the part that composes both is told to put one inside the other, not beside it', async () => {
		const { task, run } = judged(everyPart);
		await run();
		const brief = task('-hub-lists-page').instructions;
		expect(brief).toContain(
			'Slots: HubListsListsTable takes HubListsHeader through its snippet prop `header`.'
		);
		expect(brief).toContain(
			'{#snippet header()}<HubListsHeader ... />{/snippet} between the <HubListsListsTable> tags'
		);
		expect(brief).toContain('not before or after it');
	});
});

describe('a frame several parts are built on', () => {
	test('the frame is told to draw the frame alone and take its content as children', async () => {
		const { task, run } = judged(everyPart);
		await run();
		const input = task('-header');
		expect(input.instructions).toContain(
			'Frame: this part is the frame around HubListsPage, Lists table. Its crop shows one of them whole, but draw only the frame itself'
		);
		expect(input.instructions).toContain('`children?: Snippet`');
		expect(input.instructions).toContain('{@render children?.()}');
		expect(input.instructions).toContain('Draw none of the text or controls the crop shows');
		expect(input.instructions).not.toContain('Slot:');
		expect(input.wantedContract.inputs.at(-1)).toMatchObject({
			name: 'slot children',
			description: expect.stringContaining('What HubListsPage, Lists table show')
		});
	});

	test('a part built on the frame is told to render everything it shows inside it', async () => {
		const { task, run } = judged(everyPart);
		await run();
		expect(task('-hub-lists-page').instructions).toContain(
			"Frame: HubListsHeader is this part's frame and draws only the surface. Render everything this part shows between the <HubListsHeader> and </HubListsHeader> tags"
		);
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

	test('a worker that fails after check rounds keeps the shared tester last verdict in the receipt', async () => {
		const { run } = judged(everyPart, {
			status: 'failed',
			error: 'Declared task check failed after 4 rounds.',
			checkPassed: false
		});
		const receipt = await run();
		const stages = receipt.taskBuild!.parts[0].stages;
		expect(stages.filter((row) => row.stage === 'code')).toMatchObject([
			{ result: 'fail', detail: 'worker failed: Declared task check failed after 4 rounds.' }
		]);
		expect(stages.filter((row) => row.stage === 'tester')).toMatchObject([
			{
				actor: 'harness part tester',
				result: 'fail',
				cause: 'code',
				detail: `judge ${judge.hash}: verdict on Pill`
			}
		]);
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

describe('provider auth failures fail fast', () => {
	test('a zero-cost login error records cause auth and stops starting more parts in the wave', async () => {
		const { fake, run } = judged(everyPart, {
			status: 'failed',
			error: 'Invalid API key · Please run /login',
			costUsd: 0,
			checkPassed: false
		});
		const receipt = await run(receiptFixture(buildPlanFixture(), { concurrency: 1 }));
		expect(receipt.status).toBe('build-blocked');
		expect(fake.calls.filter((call) => call.startsWith('work'))).toHaveLength(1);
		expect(receipt.taskBuild!.parts[0].stages.at(-1)).toMatchObject({
			stage: 'code',
			result: 'fail',
			cause: 'auth',
			costUsd: 0
		});
	});
});
