import { describe, expect, test } from 'vitest';
import { buildTaskInput } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { taskInputSchema } from '../../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import { buildPlanFixture } from './buildTaskFixture';
import { realPageTask } from './realPageTask';

const plan = buildPlanFixture();
const built = newTaskBuild('zv81my49pj', plan, 'packages/hub/src/routes/lists/+page.svelte', {
	codeModel: 'claude-haiku-5-5',
	intelligence: 'medium',
	exists: () => false
});
const part = built.parts[0];
const judge = { rows: `${plan.folder}/part-rows.json`, hash: 'h', out: '/out' };
const box = { x: 1025, y: 244, width: 154, height: 8 };
const row = (kind: string, id: string, value: string, look?: object) => ({
	...{ id, kind, value, box, ...(kind === 'text' ? {} : { role: kind }) },
	...{ kind: kind === 'text' ? 'text' : 'control', ...(look ? { look } : {}) }
});

/** The brief of one part whose rows the build fixed with these look facts. */
const brief = (fixed: object) =>
	buildTaskInput(plan, built, part, {
		...{ module: 'hub.part', judge },
		rows: { part: part.name, ...fixed } as never
	}).instructions;

/** The brief of the page, or of a section, whose rows the build fixed with these facts. */
const wholeBrief = (of: 'page' | 'section') => (fixed: object) => {
	const whole = built.parts.find(({ kind }) => kind === of)!;
	const rows = { part: whole.name, ...fixed } as never;
	return buildTaskInput(plan, built, whole, { module: 'hub.part', judge, rows }).instructions;
};
const pageBrief = wholeBrief('page');
const sectionBrief = wholeBrief('section');

describe('what a worker is told of the look the shared tester judges', () => {
	test('struck texts, dashed and filled controls, painted colours and boxes, in plain words', () => {
		const told = brief({
			rows: [
				row('text', 'e77', 'To do', { struck: false }),
				row('text', 'e181', 'Bread', { struck: true }),
				row('link', 'e237', 'Add an agent', { border: 'dashed', fill: 'none' }),
				row('switch', 'e216', 'Show on Home', { border: 'none', fill: { hue: 163 } }),
				row('link', 'e68', 'Edit list', { border: 'solid', fill: 'none' })
			],
			struck: [{ id: 'e192', value: 'Eggs' }],
			paints: [
				{ id: 'e205', hue: 163, box },
				{ id: 'e216', hue: 163, box }
			],
			surfaces: [{ id: 'e75', box, rows: ['e77', 'e181', 'e237'] }]
		});
		expect(told).toContain(
			[
				'Look, read from the approved design by script and judged by the shared tester:',
				'- text "Bread" (e181): struck through',
				'- link "Add an agent" (e237): a dashed border, no colour fill',
				'- switch "Show on Home" (e216): filled green (hue 163)',
				'- text "Eggs" (e192): struck through',
				'- e205, about 154x8px: painted green (hue 163)',
				'- one box (e75) around the 3 rows from text "To do" (e77) to link "Add an agent" (e237)',
				'The tester fails a mismatch both ways'
			].join('\n')
		);
		// Build #1: "yellow: --hx-color-primary" was built dark brown. No colour word names a token.
		expect(told).not.toMatch(/(green|yellow|red|blue): --hx-color/);
		expect(told).toContain('the theme token the Colours list of this part names for it');
		expect(told).toContain('Rows of one box sit inside one border, shadow or background');
	});

	test('a part with nothing struck, dashed, painted or boxed, or an older plan, is told nothing', () => {
		const plain = [
			row('text', 'e77', 'To do', { struck: false }),
			row('link', 'e68', 'Edit list', { border: 'solid', fill: 'none' })
		];
		expect(brief({ rows: plain })).not.toContain('Look, read from the approved design');
		const older = [row('text', 'e77', 'To do'), row('link', 'e68', 'Edit list')];
		expect(brief({ rows: older })).not.toContain('Look, read from the approved design');
		expect(brief({ rows: older })).toContain('- e68 link "Edit list"');
	});
});

describe('unread look elements in the worker brief', () => {
	test('unread look elements are named in the brief as a plan defect the worker cannot fix', () => {
		const plain = [row('text', 'e77', 'To do')];
		const moved = brief({
			rows: plain,
			unread: {
				ids: ['e50', 'e51'],
				why: 'e50 is at 10,20 107x21 in the plan and at 10,20 89x18 in the approved artboard as it renders now'
			}
		});
		expect(moved).toContain(
			'Look not read by script: look was not read by script for e50, e51 (e50 is at 10,20 107x21 in the plan and at 10,20 89x18 in the approved artboard as it renders now). The shared tester fails this part until the page is planned again: a plan defect, not something you can fix in the part.'
		);
		const cropMoved = brief({
			rows: plain,
			unread: {
				ids: ['e10'],
				crop: true,
				why: 'e10 is at 0,0 100x40 in the plan and at 0,0 80x40 in the approved artboard as it renders now'
			}
		});
		expect(cropMoved).toContain(
			"Look not read by script: this part's crop moved, so its look was not read by script"
		);
	});
});

describe('what a worker is told of the phone size', () => {
	test('the page is told the rows of the phone artboard and what it leaves out', () => {
		const at = (x: number, y: number) => ({ x, y, width: 60, height: 20 });
		const phone = {
			...{ width: 390, height: 844, absent: ['e68'] },
			rows: [
				{ id: 'p1', kind: 'text', value: '5 of 12 done', box: at(290, 110) },
				{ id: 'p4', kind: 'control', role: 'button', value: 'Add', box: at(294, 740) }
			]
		};
		const rows = [row('text', 'e77', 'To do'), row('link', 'e68', 'Edit list')];
		const told = pageBrief({ rows, phone });
		expect(told).toContain(
			[
				'Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there the page is that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):',
				'- text "5 of 12 done" (p1) at 290,110, 60x20px',
				'- button "Add" (p4) at 294,740, 60x20px',
				'It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):',
				'- link "Edit list" (e68)',
				'At 390px wide nothing may be wider than the screen'
			].join('\n')
		);
		// Without a phone artboard a section must still fit the phone; a component is not told.
		expect(sectionBrief({ rows })).toContain('At 390px wide nothing may be wider than the screen');
		expect(sectionBrief({ rows })).not.toContain('Phone, read from the approved phone artboard');
		expect(brief({ rows })).not.toContain('At 390px wide');
		// The page is told which rows its sections draw there, so it never draws them a second time.
		const shares = [{ part: 'Progress', rows: ['p1'] }];
		expect(pageBrief({ rows, phone: { ...phone, shares } })).toContain(
			[
				'These sections draw rows of it and were judged on them at the phone size before the page: compose each section there and never draw its rows again in the page:',
				'- Progress: p1'
			].join('\n')
		);
	});
});

describe('what a section is told of the phone size', () => {
	test('a section is told its share of the phone artboard, or that the phone shows none of it', () => {
		// Run 122: 'To do' and '7' stayed on the phone inside a section only the page was judged on.
		const at = (x: number, y: number) => ({ x, y, width: 60, height: 20 });
		const rows = [row('text', 'e77', 'To do'), row('text', 'e92', 'Oat milk')];
		const share = {
			...{ width: 390, height: 844, absent: ['e77'] },
			rows: [{ id: 'p6', kind: 'text', value: 'Oat milk', box: at(56, 170) }]
		};
		expect(sectionBrief({ rows, phone: share })).toContain(
			[
				'Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: there this section is its share of that artboard, not the desktop layout stacked. It shows each of these, placed as the artboard places them (above, below and side by side):',
				'- text "Oat milk" (p6) at 56,170, 60x20px',
				'It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):',
				'- text "To do" (e77)',
				'At 390px wide nothing may be wider than the screen'
			].join('\n')
		);
		const none = { width: 390, height: 844, absent: ['e77', 'e92'], rows: [] };
		expect(sectionBrief({ rows, phone: none })).toContain(
			[
				'Phone, read from the approved phone artboard by script and judged by the shared tester at 390x844: that artboard shows nothing of this section, so at widths up to 600px the section shows nothing and takes no room.',
				'It does not show these desktop rows, which the phone artboard leaves out (hide them at widths up to 600px):',
				'- text "To do" (e77)',
				'- text "Oat milk" (e92)'
			].join('\n')
		);
	});
});

describe('the brief of a page of the real size', () => {
	test('the page of the 36-part plan, with its look and phone facts, is a task the queue accepts', () => {
		// Run 122: 35 of 36 parts passed and the page was never queued: its brief was 18,222 characters.
		const { plan, build, page, options } = realPageTask();
		const input = buildTaskInput(plan, build, page, options);
		const refused = taskInputSchema.safeParse(input).error?.issues.map((issue) => issue.message);
		expect(refused ?? []).toEqual([]);
		// The facts the build fixed by script are named as a committed file, not left out.
		const facts = `${plan.folder}/part-facts/hublistdetailpage.md`;
		expect(input.instructions).toContain(
			`${facts}\nRead that whole file before you write anything`
		);
		expect(input.instructions).not.toContain(
			'Contract rows, fixed by the build before you started'
		);
		expect(input.instructions.length).toBeLessThan(12_000);
		// What only this task knows stays in the brief: the sections as built, the data, the judge.
		expect(input.instructions).toContain('- HubListDetailToDoList: ');
		expect(input.instructions).toContain(`Data it shows:\n- ${plan.data[0].name}: `);
		expect(input.instructions).toContain('only the shared tester lets the part pass');
		// Every fixed row is still a contract input, so the task's contract hash covers it.
		const fixed = input.wantedContract.inputs.filter(({ name }) => name.startsWith('row '));
		expect(fixed).toHaveLength(options.rows.rows.length);
	});

	test('a part whose brief fits keeps its rows in the brief and names no file', () => {
		const told = brief({ rows: [row('text', 'e77', 'To do')] });
		expect(told).toContain('Contract rows, fixed by the build before you started');
		expect(told).toContain('- e77 text "To do"');
		expect(told).not.toContain('part-facts/');
	});

	test('every colour the part draws is listed, however many', () => {
		const colour = (_: unknown, at: number) => ({ use: 'text', colour: `rgb(${at},0,0)` });
		const told = brief({ rows: [], colours: Array.from({ length: 20 }, colour) });
		expect(told.match(/- text #[0-9a-f]{6}: no theme token/g)).toHaveLength(20);
	});
});
