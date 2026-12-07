import { describe, expect, test } from 'vitest';
import {
	interactFailures,
	interactNote
} from '../../../src/commands/development-tooling/build-command/part-tester/partInteractChecks';
import { hasClickable } from '../../../src/commands/development-tooling/build-command/part-tester/partInteract';
import { bothThemes } from '../../../src/commands/development-tooling/build-command/part-tester/partThemes';
import type {
	PartJudgeInput,
	PartReport
} from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import type { ControlTrial } from '../../../src/commands/development-tooling/build-command/part-tester/partInteract.types';

const rows = [{ id: 'e216' }, { id: 'e217' }];
const trial = (more: Partial<ControlTrial>): ControlTrial => ({
	...{ index: 0, role: 'switch', name: 'Show on Home', disabled: false, stateful: true },
	...more
});
const judge = (...trials: ControlTrial[]) => interactFailures(rows, trials, '1440x900');
const on = { before: 'true', after: 'false', changed: true };

describe('a click on a control that holds a state', () => {
	test('a toggle whose state and picture stay put fails as an interact row', () => {
		const stuck = { before: 'true', after: 'true', changed: false };
		expect(judge(trial({ click: stuck }))).toEqual([
			{
				...{ row: 'e216', check: 'interact', viewport: '1440x900' },
				expected: 'switch "Show on Home" changes its state when it is clicked',
				seen: 'its state stays "true" and its picture is the same after a click'
			}
		]);
	});

	test('a toggle that flips passes, with or without a picture change', () => {
		expect(judge(trial({ click: on }))).toEqual([]);
		expect(judge(trial({ click: { ...on, changed: false } }))).toEqual([]);
		expect(judge(trial({ click: { before: 'true', after: 'true', changed: true } }))).toEqual([]);
	});

	test('the selected option of a one-of-many control may stay selected when clicked', () => {
		const stays = { before: 'true', after: 'true', changed: false };
		const option = { role: 'button', name: 'Soonest first', click: stays };
		expect(judge(trial({ ...option, peers: ['false'] }))).toEqual([]);
		expect(judge(trial({ ...option, peers: ['false', 'false'] }))).toEqual([]);
		expect(judge(trial({ role: 'radio', click: stays }))).toEqual([]);
		expect(judge(trial({ role: 'tab', click: stays, peers: [] }))).toEqual([]);
	});

	test('an option that is not selected, and a toggle that is no option, must still change', () => {
		const idle = { before: 'false', after: 'false', changed: false };
		const stays = { before: 'true', after: 'true', changed: false };
		const button = { role: 'button', name: 'By project' };
		expect(judge(trial({ ...button, peers: ['true'], click: idle }))).toHaveLength(1);
		expect(judge(trial({ role: 'radio', click: idle }))).toHaveLength(1);
		expect(judge(trial({ ...button, peers: ['true', 'false'], click: stays }))).toHaveLength(1);
		expect(judge(trial({ ...button, peers: [], click: stays }))).toHaveLength(1);
		expect(judge(trial({ ...button, click: stays }))).toHaveLength(1);
		expect(judge(trial({ peers: ['false'], click: stays }))).toHaveLength(1);
	});

	test('a button that holds no state is not asked to change', () => {
		const same = { before: null, after: null, changed: false };
		expect(judge(trial({ role: 'button', stateful: false, click: same }))).toEqual([]);
	});
});

describe('a disabled control', () => {
	test('one that changes when it is clicked fails', () => {
		const [row] = judge(trial({ disabled: true, click: on }));
		expect(row).toMatchObject({ row: 'e216', check: 'interact' });
		expect(row.expected).toBe('disabled switch "Show on Home" stays as it is when it is clicked');
		expect(row.seen).toBe('its state went from "true" to "false" after a click');
	});

	test('one whose picture alone changes fails; one that stays put passes', () => {
		const looked = { before: null, after: null, changed: true };
		expect(judge(trial({ disabled: true, click: looked }))[0].seen).toBe(
			'its picture changed after a click'
		);
		const still = { before: 'true', after: 'true', changed: false };
		expect(judge(trial({ disabled: true, click: still }))).toEqual([]);
	});

	test('is not asked for a focus ring it cannot take', () => {
		expect(judge(trial({ disabled: true }))).toEqual([]);
	});
});

describe('the keyboard focus and the pointer on a control', () => {
	test('a control that looks the same focused as not focused fails', () => {
		const [row] = judge(
			trial({ index: 1, role: 'button', name: 'Add', focus: { changed: false } })
		);
		expect(row).toMatchObject({ row: 'e217', check: 'interact' });
		expect(row.expected).toBe('button "Add" shows where the keyboard focus is');
		expect(row.seen).toBe('it looks the same focused as not focused');
		expect(judge(trial({ focus: { changed: true } }))).toEqual([]);
	});

	test('a control that moves or hides when it is hovered fails; a pixel of play does not', () => {
		const at = (top: number): [number, number, number, number] => [10, top, 54, top + 24];
		const moved = judge(trial({ hover: { from: at(20), to: at(26), hidden: false } }));
		expect(moved[0].expected).toBe('switch "Show on Home" stays where it is when it is hovered');
		expect(moved[0].seen).toBe('it moved from 10,20 44x24 to 10,26 44x24');
		const gone = judge(trial({ hover: { from: at(20), to: at(20), hidden: true } }));
		expect(gone[0].seen).toBe('it is hidden when it is hovered');
		expect(judge(trial({ hover: { from: at(20), to: at(21), hidden: false } }))).toEqual([]);
	});
});

describe('the note on what was clicked', () => {
	test('counts the controls and the checks made', () => {
		const steps = [trial({ click: on, focus: { changed: true } }), trial({ disabled: true })];
		expect(interactNote(steps)).toBe('Interaction: 2 controls tried, 2 checks made');
	});
});

describe('the interaction of both themes in one report', () => {
	const report = (interacted: number, note: string) =>
		({
			...{ part: 'Toggle switch', kind: 'component', target: 'T.svelte', verdict: 'pass', rows: 1 },
			...{ failures: [], notes: [note], screenshots: [], interacted }
		}) as PartReport;

	test('the checks of the light and the dark theme are summed, and the dark note says dark', () => {
		const both = bothThemes(report(3, 'Interaction: a'), report(2, 'Interaction: b'));
		expect(both.interacted).toBe(5);
		expect(both.notes).toEqual(['Interaction: a', 'dark: Interaction: b']);
		expect(bothThemes(report(3, 'x')).interacted).toBe(3);
	});
});

describe('which parts are tried in the browser', () => {
	const input = (...rows: { kind: 'text' | 'control'; role?: string }[]) =>
		({ rows: { rows } }) as unknown as PartJudgeInput;

	test('only a part with a row for a control a person clicks', () => {
		expect(hasClickable(input({ kind: 'control', role: 'switch' }))).toBe(true);
		expect(hasClickable(input({ kind: 'control', role: 'link' }))).toBe(true);
		expect(hasClickable(input({ kind: 'control', role: 'textbox' }, { kind: 'text' }))).toBe(false);
		expect(hasClickable(input())).toBe(false);
	});
});
