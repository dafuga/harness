import { describe, expect, test } from 'vitest';
import { taskInputSchema } from '../../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import {
	buildTaskInput,
	checkArgv
} from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import {
	newTaskBuild,
	runTaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { mockTaskRunner } from '../../../src/commands/development-tooling/build-command/mockTaskRunner';
import { buildPlanFixture, fakePorts, partSourceFixture, receiptFixture } from './buildTaskFixture';

const target = 'packages/hub/src/routes/lists/+page.svelte';

const build = (plan = buildPlanFixture()) =>
	newTaskBuild('zv81my49pj', plan, target, {
		codeModel: 'claude-haiku-5-5',
		intelligence: 'medium',
		exists: () => false
	});

describe('build task input', () => {
	test('a planned page becomes a task the queue accepts', () => {
		const plan = buildPlanFixture();
		const built = build();
		const page = built.parts.at(-1)!;
		expect(built).toMatchObject({ feature: 'build-zv81my49pj', worker: 'build-zv81my49pj' });
		const input = taskInputSchema.parse(
			buildTaskInput(plan, built, page, { module: 'hub.page.lists' })
		);
		expect(input).toMatchObject({
			id: 'build-zv81my49pj-hub-lists-page',
			module: 'hub.page.lists',
			model: 'claude-haiku-5-5',
			intelligence: 'medium',
			assignee: 'build-zv81my49pj',
			verificationFiles: ['packages/hub/test/routes/hub-lists-page.test.ts'],
			check: {
				argv: [
					'bun',
					'run',
					'--cwd',
					'packages/hub',
					'test:unit',
					'test/routes/hub-lists-page.test.ts'
				]
			}
		});
		expect(input.wantedContract?.inputs.map((row) => row.name)).toEqual(['openLists', 'itemCount']);
		expect(input.instructions).toContain(`${plan.folder}/artboard-0.png`);
		expect(input.instructions).toContain('designs/pages/HubListsPage/desktop.html');
		// The phone artboard is a layout of its own, not the desktop layout stacked.
		expect(input.instructions).toContain(
			'Phone target: designs/pages/HubListsPage/phone.html is its own layout'
		);
		// The page composes its built sections; it does not redraw them.
		expect(input.instructions).toContain(
			'- HubListsHeader: packages/hub/src/components/planning-collaboration/HubListsHeader.svelte'
		);
		// The worker refuses any write outside the module and its test, so the brief names exactly those.
		expect(input.instructions).toContain(
			`Write only ${target} and ${page.test}; the task refuses any other file.`
		);
		// #1247/#1248: workers must run only the part's own unit test and skip slow repo-wide CLI/typecheck/audit/tmp scripts.
		expect(input.instructions).toContain(checkArgv(page.test).join(' '));
		expect(input.instructions).toMatch(/Do not run `harness` CLI commands/i);
		expect(input.instructions).toMatch(/svelte-check/i);
		expect(input.instructions).toMatch(/\/tmp/i);
		expect(input.instructions).toContain('Build from this contract and the design crop only');
	});
});

describe('build part briefs', () => {
	test('a shared component brief carries its crop, children and contract, not the page', () => {
		const plan = buildPlanFixture();
		const built = build();
		const [pillPart, row] = built.parts;
		const landed = { [pillPart.target]: partSourceFixture(pillPart.target) };
		const input = taskInputSchema.parse(
			buildTaskInput(plan, built, row, { module: 'hub.list-row', landed })
		);
		expect(input.title).toBe('Build component ListRow');
		expect(input.wantedContract?.responsibility).toBe('List row: One list');
		expect(input.instructions).toContain(
			'- Pill: packages/hub/src/components/shared-primitives/Pill.svelte'
		);
		expect(input.instructions).toContain('Plan decision: adapt');
		expect(input.instructions).not.toContain('Phone target');
		// The parent is given the props its landed child declares, not the child's markup.
		expect(input.instructions).toContain(
			`let { label, tone = 'ok' }: { label: string; tone?: 'ok' | 'late' } = $props(); // ${pillPart.target}`
		);
		expect(input.instructions).not.toContain('<span class="built-part">');
		const pill = taskInputSchema.parse(
			buildTaskInput(plan, built, pillPart, { module: 'hub.pill' })
		);
		expect(pill.instructions).toContain(`Design crop: ${plan.folder}/shared-1.png`);
		expect(pill.instructions).toContain('Composes: none');
		// No plan row names a part, so a part's content is never 'none': it arrives as props.
		for (const brief of [input, pill]) {
			expect(brief.instructions).not.toContain('Data it shows');
			expect(brief.instructions).toContain('take each as a typed prop');
			expect(brief.instructions).toContain('with two different sets of props');
			expect(brief.wantedContract?.inputs.map((item) => item.name)).toEqual(['props']);
		}
	});

	test('a composed part that is not on the build branch is named as missing, not guessed', () => {
		const built = build();
		const input = buildTaskInput(buildPlanFixture(), built, built.parts[1], {
			module: 'hub.list-row'
		});
		expect(input.instructions).toContain('Pill.svelte\n  Props: not found on the build branch');
	});

	test('a workspace test runs through its own test entrypoint, a root test under Vitest', () => {
		expect(checkArgv('test/routes/a.test.ts')).toEqual([
			'bun',
			'x',
			'vitest',
			'run',
			'test/routes/a.test.ts'
		]);
	});
});

describe('a planned child the design does not draw in the part', () => {
	const judge = { rows: 'output/build-plans/HubListsPage/run-test/part-rows.json', hash: 'ab12' };
	const pill = 'packages/hub/src/components/shared-primitives/Pill.svelte';
	const rows = (unshown?: string[]) => ({ part: 'List row', rows: [], unshown });
	const task = (unshown?: string[]) => {
		const built = build();
		const out = { ...judge, out: '/builds/part-tester' };
		const given = { module: 'hub.list-row', rows: rows(unshown), judge: out };
		return buildTaskInput(buildPlanFixture(), built, built.parts[1], given);
	};

	test('is asked of the part by neither the shared tester nor the brief', () => {
		expect(task().check.argv.slice(-2)).toEqual(['--uses', pill]);
		expect(task().instructions).toContain(`- Pill: ${pill}`);
		const spared = task(['Pill']);
		expect(spared.check.argv).not.toContain('--uses');
		expect(spared.instructions).toContain('Composes: none');
		expect(spared.instructions).not.toContain(pill);
	});

	test('is named on the task row of the receipt, where a person reads why', async () => {
		const fake = fakePorts();
		const landed = fake.ports.source;
		const fixed = { parts: ['Pill', 'Header', 'Lists table', 'HubListsPage'], page: [] };
		const parts = [...fixed.parts.map((part) => ({ part, rows: [] })), rows(['Pill'])];
		fake.ports.judge = async () => ({ ...judge, out: '/builds/part-tester' });
		fake.ports.source = async (path) =>
			path === judge.rows ? JSON.stringify({ ...fixed, parts }) : landed(path);
		fake.ports.verdict = async () => 'verdict';
		const receipt = await runTaskBuild(
			receiptFixture(),
			buildPlanFixture(),
			fake.ports,
			async () => {
				return undefined;
			}
		);
		const detail = (name: string) =>
			receipt.taskBuild!.parts.find((part) => part.name === name)!.stages[0].detail;
		expect(detail('List row')).toContain(
			'; the plan\'s "used by" names this part for Pill, but the design draws none here: not required'
		);
		expect(detail('Pill')).not.toContain('used by');
	});
});

describe('a part whose crop shows no text', () => {
	const box = { x: 0, y: 0, width: 80, height: 20 };
	const open = { id: 'e31', kind: 'control' as const, role: 'button', value: 'Open', box };
	const judge = { rows: 'part-rows.json', hash: 'ab12', out: '/builds/part-tester' };
	const brief = (fixed: object) => {
		const [built, rows] = [build(), { part: 'List row', rows: [], ...fixed }];
		const given = { module: 'hub.list-row', rows, judge };
		return buildTaskInput(buildPlanFixture(), built, built.parts[1], given).instructions;
	};
	const none = 'The crop shows no text: draw none.';

	test('is told to draw none and that the shared tester fails text of its own', () => {
		// Run 113: Progress bar, cropped at the bar alone, drew a "5 of 12 done" caption.
		expect(brief({ box, rows: [open] })).toContain(
			`${none} A label, count or caption near it belongs to the part that composes this one; an accessible name (aria-label) is not visible text. The shared tester fails this part if it shows any text of its own.`
		);
	});

	test('a part with a text row, a frame and a part cropped at no element are not told so', () => {
		const frame = { part: 'Lists table', prop: 'children', box, frame: true };
		expect(brief({ box, rows: [{ ...open, kind: 'text' }] })).not.toContain(none);
		expect(brief({ box, slots: [frame] })).not.toContain(none);
		expect(brief({ rows: [open] })).not.toContain(none);
	});
});

describe('a page built from nine sections', () => {
	test('gets a tester check the task queue accepts: every section in one --uses argument', () => {
		// Run 113: one --uses pair for each section made 39 arguments and the queue refused the page.
		const plan = buildPlanFixture();
		const section = { description: 'A section', usedBy: [plan.name] };
		const nine = Array.from({ length: 9 }, (_, at) => ({ ...section, name: `Section ${at + 1}` }));
		plan.main = [plan.main[0], ...nine];
		const built = build(plan);
		const page = built.parts.find((part) => part.kind === 'page')!;
		const judge = { rows: 'part-rows.json', hash: 'ab12'.repeat(16), out: '/builds/part-tester' };
		const given = { module: 'hub.page', rows: { part: plan.name, rows: [] }, judge };
		const { argv } = taskInputSchema.parse(buildTaskInput(plan, built, page, given)).check!;
		expect(argv.filter((argument) => argument === '--uses')).toHaveLength(1);
		expect(argv.at(-1)!.split(',')).toHaveLength(9);
	});
});

describe('MOCK build runner', () => {
	test('is off unless asked for and refused in production', () => {
		expect(mockTaskRunner(['a.test.ts'], {})).toBeUndefined();
		expect(() =>
			mockTaskRunner(['a.test.ts'], { HARNESS_BUILD_MOCK_RUNNER: '1', NODE_ENV: 'production' })
		).toThrow('refused in production');
	});
});
