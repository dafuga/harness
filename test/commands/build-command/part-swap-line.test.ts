import { describe, expect, test } from 'vitest';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import { confirmAnswerPlan, question, tree } from './inlineSpanFixture';
import { swapped, type Built, type Props } from './swapPageFixture';

const fixed = 'comes from a prop: gone once every example value changed';

describe('a label and its count in one element: <h2>Needs you <span>3</span></h2>', () => {
	const elements = tree([
		['e1', '-', 'h2', 'Needs you', 0, 0, 120, 22],
		['t1', 'e1', 'text', 'Needs you', 0, 2, 70, 18],
		['e2', 'e1', 'span', '3', 76, 2, 20, 18]
	]);
	const part = { name: 'Group heading', description: 'A heading with a count.', usedBy: [] };
	const plan = { main: [], data: [], shared: [part], elements };
	const [rows] = buildPartRows({
		...plan,
		visual: [{ name: part.name, elementIds: ['e1'] }]
	}).parts;

	test('its rows are the line a person reads and the count by itself', () => {
		expect(rows.rows.map((row) => `${row.id} ${row.value}`)).toEqual(['e1 Needs you 3', 'e2 3']);
	});

	test('the label and the count from props: nothing is fixed content', async () => {
		const example = { label: 'Needs you', count: '3' };
		expect(await swapped(rows, example, ({ label, count }) => [label, count])).toEqual([]);
	});

	test('a hardcoded count fails, though the line changes with the label', async () => {
		const built: Built = ({ label }) => [label, '3'];
		expect(await swapped(rows, { label: 'Needs you' }, built)).toEqual([`e2: text "3" ${fixed}`]);
	});

	test('a hardcoded label fails, though the line changes with the count', async () => {
		// The line "Needs you 3" is gone as soon as the count changes: its own text is held too.
		const built: Built = ({ count }) => ['Needs you', count];
		expect(await swapped(rows, { count: '3' }, built)).toEqual([
			`e1: its own text "Needs you" ${fixed}`
		]);
	});

	test('the whole line hardcoded fails on the line and on the count, each once', async () => {
		expect(await swapped(rows, {}, () => ['Needs you', '3'])).toEqual([
			`e1: text "Needs you 3" ${fixed}`,
			`e2: text "3" ${fixed}`
		]);
	});
});

describe('the question of HubConfirmAnswerDialog: wording around two values in spans', () => {
	const rows = buildPartRows(confirmAnswerPlan).parts.find(
		(part) => part.part === 'Decision summary'
	)!;
	const effect = { effect: '{option effect}' };
	const [kind, option] = ['{decision kind}', '{option label}'];
	const asked = (props: Props) => [
		...['This is a', props.kind ?? kind, 'decision. Answer', props.option ?? option, '?'],
		props.effect
	];

	test('both values from props: the wording between them may be fixed', async () => {
		expect(await swapped(rows, { kind, option, ...effect }, asked)).toEqual([]);
	});

	test('either value hardcoded fails on its own row', async () => {
		expect(await swapped(rows, { option, ...effect }, asked)).toEqual([
			`e199: text "{decision kind}" ${fixed}`
		]);
		expect(await swapped(rows, { kind, ...effect }, asked)).toEqual([
			`e200: text "{option label}" ${fixed}`
		]);
	});

	test('the whole question hardcoded fails on the line and on both values', async () => {
		expect(await swapped(rows, effect, asked)).toEqual([
			`e198: text "${question}" ${fixed}`,
			`e199: text "{decision kind}" ${fixed}`,
			`e200: text "{option label}" ${fixed}`
		]);
	});
});
