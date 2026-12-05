import { describe, expect, test } from 'vitest';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import { confirmAnswerPlan } from './inlineSpanFixture';
import { swapped, type Built } from './swapPageFixture';

const fixed = 'comes from a prop: gone once every example value changed';
const said = (paths: string) =>
	`the value passed as ${paths} is shown (the example "Confirm answer" was)`;

/**
 * Batch 9, item dbqq2p, candidate 72c7c81f: the footer of HubConfirmAnswerDialog takes a heading
 * it shows on a phone only, and its example gives the heading and the Confirm button one value.
 */
describe('two props with one example value, one of them hidden at the desktop size', () => {
	const rows = buildPartRows(confirmAnswerPlan).parts.find(
		(part) => part.part === 'Dialog actions'
	)!;
	const example = {
		heading: 'Confirm answer',
		cancelLabel: 'Cancel',
		confirmLabel: 'Confirm answer'
	};
	const phoneOnly = (text: string) => ({ text, upTo: 600 });

	test('the footer rows are its two buttons', () => {
		expect(rows.rows.map((row) => `${row.id} ${row.kind} ${row.value}`)).toEqual([
			...['e208 text Cancel', 'e208 control Cancel'],
			...['e209 text Confirm answer', 'e209 control Confirm answer']
		]);
	});

	test('the value is shown once and one of the two changes: the hidden prop is not asked for', async () => {
		const built: Built = (props) => [
			phoneOnly(props.heading),
			props.cancelLabel,
			props.confirmLabel
		];
		expect(await swapped(rows, example, built, 'section')).toEqual([]);
	});

	test('the value is shown once and neither prop changes it: one failure, naming both', async () => {
		const built: Built = (props) => [phoneOnly(props.heading), props.cancelLabel, 'Confirm answer'];
		expect(await swapped(rows, example, built, 'section')).toEqual([
			`example.heading: ${said('example.heading or example.confirmLabel')}`,
			`e209: text "Confirm answer" ${fixed}`,
			`e209: button "Confirm answer" ${fixed}`
		]);
	});

	test('the value is shown twice and one showing is fixed text: that prop still fails', async () => {
		const built: Built = (props) => ['Confirm answer', props.cancelLabel, props.confirmLabel];
		expect(await swapped(rows, example, built, 'section')).toEqual([
			`example.heading: ${said('example.heading')}`,
			`e209: text "Confirm answer" ${fixed}`,
			`e209: button "Confirm answer" ${fixed}`
		]);
	});

	test('a page that does not say how often a value is shown is judged as before', async () => {
		// An older page answer has no counts: every prop whose value is seen must show its change.
		const built: Built = (props) => [
			phoneOnly(props.heading),
			props.cancelLabel,
			props.confirmLabel
		];
		expect(await swapped(rows, example, built, 'section', false)).toEqual([
			`example.heading: ${said('example.heading')}`
		]);
	});
});
