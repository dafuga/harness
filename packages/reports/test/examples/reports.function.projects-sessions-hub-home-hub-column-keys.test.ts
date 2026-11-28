import { test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import {
	columnKeyTarget,
	isColumnKey
} from '../../src/components/projects-sessions/hub-home/hubColumnKeys';
import type { ColumnDirection } from '../../src/components/projects-sessions/hub-home/hubColumnKeys.types';

const UNIT_ID = 'reports.function.projects-sessions-hub-home-hub-column-keys';
const IDS = ['todo', 'progress', 'blocked', 'done'];

function checkTargets(
	cases: Array<{
		name: string;
		input: { ids: string[]; current: string; key: string; dir?: ColumnDirection };
		output: string | null;
	}>
) {
	for (const { input, output } of cases) {
		expect(columnKeyTarget(input.ids, input.current, input.key, input.dir)).toBe(output);
	}
	return cases;
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	const meta = { unitId: UNIT_ID, symbol: 'columnKeyTarget', evidence: 'examples-cases' };
	recordExampleCases({ ...meta, state, file: `${state}.json` }, cases);
}

test('Arrow keys move to the neighbour column and wrap around', () => {
	const cases = checkTargets([
		{
			name: 'ArrowRight moves to the next column',
			input: { ids: IDS, current: 'progress', key: 'ArrowRight' },
			output: 'blocked'
		},
		{
			name: 'ArrowLeft moves to the previous column',
			input: { ids: IDS, current: 'progress', key: 'ArrowLeft' },
			output: 'todo'
		},
		{
			name: 'ArrowRight from the last column wraps to the first',
			input: { ids: IDS, current: 'done', key: 'ArrowRight' },
			output: 'todo'
		},
		{
			name: 'ArrowLeft from the first column wraps to the last',
			input: { ids: IDS, current: 'todo', key: 'ArrowLeft' },
			output: 'done'
		}
	]);
	record('arrow-keys-move-to-the-neighbour-column-and-wrap-around', cases);
});

test('Home and End jump to the first and last column', () => {
	const cases = checkTargets([
		{
			name: 'Home gives the first column',
			input: { ids: IDS, current: 'blocked', key: 'Home' },
			output: 'todo'
		},
		{
			name: 'End gives the last column',
			input: { ids: IDS, current: 'todo', key: 'End' },
			output: 'done'
		},
		{
			name: 'Home ignores a right-to-left layout',
			input: { ids: IDS, current: 'blocked', key: 'Home', dir: 'rtl' },
			output: 'todo'
		},
		{
			name: 'End ignores a right-to-left layout',
			input: { ids: IDS, current: 'todo', key: 'End', dir: 'rtl' },
			output: 'done'
		}
	]);
	const keyCases = ['Home', 'End', 'ArrowLeft', 'ArrowRight'].map((key) => ({
		name: `isColumnKey accepts ${key}`,
		input: { key },
		output: true
	}));
	for (const { input, output } of keyCases) expect(isColumnKey(input.key)).toBe(output);
	record('home-and-end-jump-to-the-first-and-last-column', [...cases, ...keyCases]);
});

test('Other keys, unknown columns and right-to-left layouts are handled', () => {
	const otherKeys = ['Enter', 'ArrowUp', 'home'];
	const keyCases = otherKeys.map((key) => ({
		name: `isColumnKey rejects ${key}`,
		input: { key },
		output: false
	}));
	const cases = checkTargets([
		...otherKeys.map((key) => ({
			name: `${key} does not move`,
			input: { ids: IDS, current: 'progress', key },
			output: null
		})),
		{
			name: 'An unknown current column does not move',
			input: { ids: IDS, current: 'archive', key: 'ArrowRight' },
			output: null
		},
		{
			name: 'An empty board does not move',
			input: { ids: [], current: 'todo', key: 'ArrowRight' },
			output: null
		},
		{
			name: 'A single column stays put',
			input: { ids: ['done'], current: 'done', key: 'ArrowRight' },
			output: 'done'
		},
		{
			name: 'ArrowRight moves back in a right-to-left layout',
			input: { ids: IDS, current: 'progress', key: 'ArrowRight', dir: 'rtl' },
			output: 'todo'
		},
		{
			name: 'ArrowLeft moves forward in a right-to-left layout',
			input: { ids: IDS, current: 'progress', key: 'ArrowLeft', dir: 'rtl' },
			output: 'blocked'
		}
	]);
	for (const { input, output } of keyCases) expect(isColumnKey(input.key)).toBe(output);
	record('other-keys-unknown-columns-and-right-to-left-layouts-are-handled', [
		...cases,
		...keyCases
	]);
});
