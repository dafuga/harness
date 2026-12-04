import { test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { startColumn } from '../../src/components/projects-sessions/hub-home/hubColumnStart';
import type {
	StartColumnId,
	StartColumnInput
} from '../../src/components/projects-sessions/hub-home/hubColumnStart.types';

const UNIT_ID = 'reports.function.projects-sessions-hub-home-hub-column-start';
const NOW = Date.parse('2026-11-21T22:30:00Z');
const MINUTE = 60_000;
const HOUR = 3_600_000;

/** Converts plain-JSON counts (such as 'NaN') into the numbers the function receives. */
function toInput(raw: {
	stored: string | null;
	storedAt: number | null;
	counts: Record<StartColumnId, number | string>;
	needsYou: number;
	now: number;
}): StartColumnInput {
	const { needs, todo, progress, waiting, done } = raw.counts;
	const counts = {
		needs: Number(needs),
		todo: Number(todo),
		progress: Number(progress),
		waiting: Number(waiting),
		done: Number(done)
	};
	return { ...raw, counts };
}

const NONE: Parameters<typeof toInput>[0] = {
	stored: null,
	storedAt: null,
	counts: { needs: 0, todo: 0, progress: 0, waiting: 0, done: 0 },
	needsYou: 0,
	now: NOW
};

function caseList(
	cases: { name: string; input: Parameters<typeof toInput>[0]; output: StartColumnId }[]
) {
	return cases;
}

function runCases(cases: ReturnType<typeof caseList>): void {
	for (const item of cases) {
		expect(startColumn(toInput(item.input))).toBe(item.output);
	}
}

function record(state: string, cases: ReturnType<typeof caseList>): void {
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'startColumn',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('Questions waiting always open the Needs you column', () => {
	const cases = caseList([
		{
			name: 'Two questions waiting over a fresh, busy Done column',
			input: {
				...NONE,
				stored: 'done',
				storedAt: NOW - MINUTE,
				counts: { needs: 0, todo: 0, progress: 0, waiting: 0, done: 3 },
				needsYou: 2
			},
			output: 'needs'
		},
		{
			name: 'One question waiting with every count at zero',
			input: { ...NONE, needsYou: 1 },
			output: 'needs'
		}
	]);
	runCases(cases);
	record('questions-waiting-always-open-the-needs-you-column', cases);
});

test('A recent remembered column with work is kept', () => {
	const doneFour = { needs: 0, todo: 0, progress: 0, waiting: 0, done: 4 };
	const cases = caseList([
		{
			name: 'Done remembered one hour ago with four done items',
			input: { ...NONE, stored: 'done', storedAt: NOW - HOUR, counts: doneFour },
			output: 'done'
		},
		{
			name: 'Done remembered exactly twelve hours ago',
			input: { ...NONE, stored: 'done', storedAt: NOW - 12 * HOUR, counts: doneFour },
			output: 'done'
		},
		{
			name: 'Todo remembered ten minutes ago with three todo items',
			input: {
				...NONE,
				stored: 'todo',
				storedAt: NOW - 10 * MINUTE,
				counts: { needs: 0, todo: 3, progress: 0, waiting: 0, done: 0 }
			},
			output: 'todo'
		}
	]);
	runCases(cases);
	record('a-recent-remembered-column-with-work-is-kept', cases);
});

test('Otherwise the first busy column opens, In progress first', () => {
	const busy = { needs: 0, todo: 2, progress: 0, waiting: 1, done: 5 };
	const doneEmpty = { needs: 0, todo: 2, progress: 0, waiting: 1, done: 0 };
	const cases = caseList([
		{
			name: 'Done remembered thirteen hours ago opens the first busy column',
			input: { ...NONE, stored: 'done', storedAt: NOW - 13 * HOUR, counts: busy },
			output: 'waiting'
		},
		{
			name: 'Remembered time in the future does not count as recent',
			input: { ...NONE, stored: 'done', storedAt: NOW + MINUTE, counts: busy },
			output: 'waiting'
		},
		{
			name: 'Unknown stored column is ignored',
			input: { ...NONE, stored: 'archive', storedAt: NOW - MINUTE, counts: busy },
			output: 'waiting'
		},
		{
			name: 'Remembered column with no work is ignored',
			input: { ...NONE, stored: 'done', storedAt: NOW - MINUTE, counts: doneEmpty },
			output: 'waiting'
		},
		{
			name: 'No remembered column opens the first busy column',
			input: { ...NONE, counts: busy },
			output: 'waiting'
		},
		{
			name: 'Todo is the first busy column when Waiting is empty',
			input: { ...NONE, counts: { needs: 0, todo: 2, progress: 0, waiting: 0, done: 5 } },
			output: 'todo'
		},
		{
			name: 'All counts at zero opens In progress',
			input: { ...NONE },
			output: 'progress'
		},
		{
			name: 'A progress count of NaN is treated as zero',
			input: { ...NONE, counts: { needs: 0, todo: 0, progress: 'NaN', waiting: 0, done: 2 } },
			output: 'done'
		}
	]);
	runCases(cases);
	record('otherwise-the-first-busy-column-opens-in-progress-first', cases);
});
