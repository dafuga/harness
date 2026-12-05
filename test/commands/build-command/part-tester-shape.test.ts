import { describe, expect, test } from 'vitest';
import { buildTaskInput } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { judgePart } from '../../../src/commands/development-tooling/build-command/part-tester/judgePart';
import type { PartTools } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { buildPlanFixture } from './buildTaskFixture';

const box = { x: 0, y: 0, width: 10, height: 10 };
const text = (id: string, value: string, look?: object) => ({
	...{ id, kind: 'text', value, box },
	...(look ? { look } : {})
});
const control = (role: string, id: string, value: string, look: object) => ({
	...text(id, value, look),
	...{ kind: 'control', role }
});
/** One row as the page shows it once, with the look the browser read. */
const seen = (look?: object) => ({
	...{ ok: true, seen: 'visible', count: 1, edges: [0, 0, 60, 20] },
	...(look ? { look } : {})
});

/**
 * The tester over a part whose sight it is told: no browser and no project, so each case states
 * the rows the build fixed and what Chromium would answer. Only look failures are read.
 */
async function judged(rows: object[], sights: object[]) {
	const renderer = {
		project: { root: '.', styles: [], html: '' },
		part: async () => ({ html: () => ({ head: '', body: '' }) }),
		styles: async () => ''
	};
	const page = { look: async () => ({ values: [], built: null, texts: [], rows: sights }) };
	const fixed = { part: 'Part', rows };
	const input = { repo: '.', kind: 'page', target: 'P.svelte', rows: fixed, out: '.', stem: 'p' };
	const report = await judgePart(input as never, { renderer, page } as unknown as PartTools);
	return report.failures
		.filter(({ check, viewport }) => check === 'look' && viewport === '1440x900')
		.map((failure) => [failure.row, failure.expected, failure.seen]);
}
const asDesigned = 'as the design has it';

describe('the size of a text against the approved artboard', () => {
	const title = text('e49', 'Groceries', { struck: false, size: 18 });

	test('a text is not built larger or smaller than the design draws it', async () => {
		// Run 114: the page title was larger than the design's 18px; no row judged a text's size.
		expect(await judged([title], [seen({ struck: false, size: 28 })])).toEqual([
			['e49', `"Groceries" in 18px text, ${asDesigned}`, '28px text']
		]);
		expect(await judged([title], [seen({ struck: false, size: 14 })])).toEqual([
			['e49', `"Groceries" in 18px text, ${asDesigned}`, '14px text']
		]);
	});

	test('2px or 15 percent either way is the same size, and a size not read is left alone', async () => {
		for (const size of [16, 18, 20, 20.7])
			expect(await judged([title], [seen({ struck: false, size })])).toEqual([]);
		const small = text('e93', 'Family added', { struck: false, size: 12 });
		expect(await judged([small], [seen({ struck: false, size: 14 })])).toEqual([]);
		expect(await judged([title], [seen({ struck: false })])).toEqual([]);
		expect(
			await judged([text('e49', 'Groceries', { struck: false })], [seen({ size: 28 })])
		).toEqual([]);
	});
});

describe('a text on one line against the approved artboard', () => {
	const due = text('e221', 'Sat 5 Dec, 10:00', { struck: false, lines: 1 });

	test('a text the design draws on one line cannot be wrapped', async () => {
		// Run 114: the Due value wrapped onto two lines beside its label.
		expect(await judged([due], [seen({ struck: false, lines: 2 })])).toEqual([
			['e221', `"Sat 5 Dec, 10:00" on one line, ${asDesigned}`, 'wrapped onto 2 lines']
		]);
		expect(await judged([due], [seen({ struck: false, lines: 1 })])).toEqual([]);
	});

	test('only a single line is fixed: other texts wrap as they like', async () => {
		const hint = text('e238', 'They add items', { struck: false });
		expect(await judged([hint], [seen({ struck: false, lines: 3 })])).toEqual([]);
		expect(await judged([due], [seen({ struck: false })])).toEqual([]);
	});
});

describe('the box of a control against the approved artboard', () => {
	const look = { border: 'none', fill: 'none' };
	const tick = control('checkbox', 'e87', 'Oat milk', {
		...look,
		shape: { width: 22, height: 22 }
	});

	test('a small box the design draws keeps its width and height', async () => {
		// Run 114: tick boxes were wide rounded rectangles, padded by the app's base input style.
		const wide = seen({ ...look, hues: [], shape: { width: 32, height: 24 } });
		expect(await judged([tick], [wide])).toEqual([
			['e87', `checkbox "Oat milk" drawn as a 22x22px box, ${asDesigned}`, 'a 32x24px box']
		]);
		const near = seen({ ...look, hues: [], shape: { width: 24, height: 20 } });
		expect(await judged([tick], [near])).toEqual([]);
	});

	test('a box larger than 48px follows its text, and a box not drawn is left alone', async () => {
		const add = control('button', 'e81', 'Add', { ...look, shape: { width: 58, height: 44 } });
		const wider = seen({ ...look, hues: [], shape: { width: 90, height: 44 } });
		expect(await judged([add], [wider])).toEqual([]);
		expect(await judged([tick], [seen({ ...look, hues: [] })])).toEqual([]);
	});
});

describe('what a worker is told of the sizes the shared tester judges', () => {
	const plan = buildPlanFixture();
	const built = newTaskBuild('zv81my49pj', plan, 'packages/hub/src/routes/lists/+page.svelte', {
		...{ codeModel: 'claude-haiku-5-5', intelligence: 'medium' },
		exists: () => false
	});
	const judge = { rows: `${plan.folder}/part-rows.json`, hash: 'h', out: '/out' };

	test('each text size, the small boxes and the single lines, in plain words', () => {
		const rows = [
			text('e49', 'Groceries', { struck: false, size: 18, lines: 1 }),
			text('e92', 'Oat milk', { struck: false, size: 14, lines: 1 }),
			text('e113', 'Lemons', { struck: false, size: 14 }),
			control('checkbox', 'e87', 'Oat milk', { shape: { width: 22, height: 22 } }),
			control('button', 'e81', 'Add', { shape: { width: 58, height: 44 } })
		];
		const told = buildTaskInput(plan, built, built.parts[0], {
			...{ module: 'hub.part', judge },
			rows: { part: built.parts[0].name, rows } as never
		}).instructions;
		expect(told).toContain(
			[
				'Look, read from the approved design by script and judged by the shared tester:',
				'- 18px text: "Groceries"',
				'- 14px text: "Oat milk", "Lemons"',
				'- checkbox "Oat milk" (e87): its box is drawn 22x22px',
				'- sizes are judged within 2px or 15 percent, small boxes within 3px or 20 percent'
			].join('\n')
		);
		expect(told).toContain('a text the design draws on one line is not wrapped');
		expect(told).not.toContain('58x44px');
	});
});
