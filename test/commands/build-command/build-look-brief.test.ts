import { describe, expect, test } from 'vitest';
import { buildTaskInput } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { buildPlanFixture } from './buildTaskFixture';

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
		// Colours are named by role, so the green comes from the success token, not a literal.
		expect(told).toContain('green: --hx-color-success');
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
