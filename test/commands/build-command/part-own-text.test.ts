import { describe, expect, test } from 'vitest';
import type { ContractRow } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { buildTaskInput } from '../../../src/commands/development-tooling/build-command/buildTaskInput';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { noTextFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partOwnText';
import type { PageSight } from '../../../src/commands/development-tooling/build-command/part-tester/partVisibility.types';
import { buildPlanFixture } from './buildTaskFixture';

const box = { x: 945, y: 188, width: 471, height: 280 };
const control = (role: string, value: string): ContractRow => ({
	...{ id: 'e198', kind: 'control', role, value, box }
});
/** Item y8x96z4kah, part "Answer textarea": the one frozen row, a textbox named by its placeholder. */
const answer = control('textbox', 'Write your answer…');
const part = (...rows: ContractRow[]) => ({ part: 'Answer textarea', box, rows });

/** What the tester's page answers: the texts a person sees, and whether each row was found. */
const sight = (texts: string[], met = true): PageSight => ({
	rows: [{ ok: met, seen: met ? 'found' : 'no control with that name', edges: null, count: 1 }],
	...{ values: [], built: null, texts }
});
const judged = (rows: ContractRow[], texts: string[], met = true) =>
	noTextFailures(part(...rows), sight(texts, met), '1440x960');
const seen = (rows: ContractRow[], texts: string[], met = true) =>
	judged(rows, texts, met).map((failure) => failure.seen);

describe('what a field shows of its control row', () => {
	test('the approved placeholder in the built field is not text the part draws by itself', () => {
		// Batch 9: the retained AnswerTextarea failed on `its own text "Write your answer…"`.
		expect(judged([answer], ['Write your answer…'])).toEqual([]);
	});

	test.each(['textbox', 'searchbox', 'combobox', 'spinbutton'])(
		'a %s shows the value its row names, as placeholder or as value, however it is spaced',
		(role) => {
			expect(judged([control(role, 'Search by ID or title')], ['search by  ID or title'])).toEqual(
				[]
			);
		}
	);

	test('text the design does not show is still refused, and named without the placeholder', () => {
		const failures = judged([answer], ['Write your answer…', '0 of 2000']);
		expect(failures).toMatchObject([{ row: 'Answer textarea', check: 'example' }]);
		expect(failures[0].seen).toBe('its own text "0 of 2000"');
		expect(failures[0].expected).toContain('no text but what its field holds');
	});

	test('a placeholder that is not the value of the row is still refused', () => {
		// The row is met by an aria-label; the field shows other words than the design has.
		expect(seen([answer], ['Type here'])).toEqual(['its own text "Type here"']);
		expect(seen([answer], ['Write your answer… here'])).toHaveLength(1);
	});

	test('the words of a row no field holds are a caption: the row must be met', () => {
		const words = ['its own text "Write your answer…"'];
		expect(seen([answer], ['Write your answer…'], false)).toEqual(words);
	});
});

describe('what a button shows of its control row', () => {
	const send = control('button', 'Send');

	test('a label the design shows is a text row too, so the part is not held to no text', () => {
		const label: ContractRow = { ...send, kind: 'text' };
		expect(judged([label, send], ['Send', 'now'])).toEqual([]);
	});

	test('a button that is a control row alone is an icon: drawing its name is refused', () => {
		expect(seen([send], ['Send'])).toEqual(['its own text "Send"']);
		expect(judged([send], ['×'])).toEqual([]);
	});
});

describe('the brief of a part whose crop shows no text but in its field', () => {
	const build = newTaskBuild('zv81my49pj', buildPlanFixture(), 'packages/hub/src/routes/x.svelte', {
		...{ codeModel: 'claude-haiku-5-5', intelligence: 'medium', exists: () => false }
	});
	const brief = (rows: ContractRow[]) => {
		const judge = { rows: 'part-rows.json', hash: 'ab12', out: '/builds/part-tester' };
		const given = { module: 'hub.answer', rows: part(...rows), judge };
		return buildTaskInput(buildPlanFixture(), build, build.parts[1], given).instructions;
	};
	const none = 'The crop shows no text: draw none.';
	const field = 'The crop shows no text outside its field: draw none.';

	test('says the placeholder or value of the field is not text of its own', () => {
		// The Answer textarea brief said "draw none" under a plan that names the placeholder.
		expect(brief([answer])).toContain(
			`${field} Where the crop shows the name of the control row inside the field, that is the field's placeholder or value: take it as a prop; it is not text of the part's own.`
		);
		expect(brief([answer])).toContain(
			'The shared tester fails this part if it shows any other text'
		);
		expect(brief([answer])).not.toContain(none);
	});

	test('a part of buttons alone is told as before to draw none', () => {
		expect(brief([control('button', 'Close')])).toContain(none);
		expect(brief([control('button', 'Close')])).not.toContain(field);
	});
});
