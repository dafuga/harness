import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	homeText,
	openQuestion
} from '../../packages/reports/src/lib/projects-sessions/hub-home/homeTrackerText';
import type { TrackerItemRecord } from '../../packages/reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';

const missingState = 'returns-null-for-missing-or-empty-text';
const boundedState = 'bounds-a-visible-progress-message';
const askState = 'shows-the-question-on-an-unresolved-structured-ask';
const hiddenState = 'hides-closed-or-incomplete-asks';

test('Returns null for missing or empty text', () => {
	const missing = homeText(null, 4);
	const absent = homeText(undefined, 4);
	const empty = homeText('', 4);
	expect([missing, absent, empty]).toEqual([null, null, null]);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-tracker-text',
			symbol: 'homeText',
			state: missingState,
			evidence: 'examples-cases',
			file: `${missingState}.json`
		},
		[
			{ name: 'null text', input: { value: null, max: 4 }, output: missing },
			{ name: 'undefined text', input: { max: 4 }, output: absent },
			{ name: 'empty text', input: { value: '', max: 4 }, output: empty }
		]
	);
});

test('Bounds a visible progress message', () => {
	const shortened = homeText('A small milestone', 7);
	const complete = homeText('A small milestone', 100);
	expect([shortened, complete]).toEqual(['A small', 'A small milestone']);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-tracker-text',
			symbol: 'homeText',
			state: boundedState,
			evidence: 'examples-cases',
			file: `${boundedState}.json`
		},
		[
			{ name: 'bounded message', input: { value: 'A small milestone', max: 7 }, output: shortened },
			{
				name: 'message within limit',
				input: { value: 'A small milestone', max: 100 },
				output: complete
			}
		]
	);
});

test('Shows the question on an unresolved structured ask', () => {
	const item: TrackerItemRecord = {
		id: 'task-1',
		title: 'Choose an approach',
		status: 'open',
		updated_at: '2026-01-01T00:00:00.000Z',
		needs_daniel: true,
		question: 'Which approach should we use?',
		options: [
			{ label: 'First approach', effect: 'Keeps the current design', recommended: true },
			{ label: 'Second approach', effect: 'Changes the design' }
		]
	};
	const question = openQuestion(item);
	expect(question).toBe('Which approach should we use?');
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-tracker-text',
			symbol: 'homeText',
			state: askState,
			evidence: 'examples-cases',
			file: `${askState}.json`
		},
		[{ name: 'open structured ask', input: { item }, output: question }]
	);
});

test('Hides closed or incomplete asks', () => {
	const item: TrackerItemRecord = {
		id: 'task-1',
		title: 'Choose an approach',
		status: 'open',
		updated_at: '2026-01-01T00:00:00.000Z',
		needs_daniel: true,
		question: 'Which approach should we use?',
		options: [
			{ label: 'First approach', effect: 'Keeps the current design', recommended: true },
			{ label: 'Second approach', effect: 'Changes the design' }
		]
	};
	const resolvedItem: TrackerItemRecord = { ...item, resolved: true };
	const incompleteItem: TrackerItemRecord = { ...item, options: undefined };
	const resolvedQuestion = openQuestion(resolvedItem);
	const incompleteQuestion = openQuestion(incompleteItem);
	expect([resolvedQuestion, incompleteQuestion]).toEqual([null, null]);
	recordExampleCases(
		{
			unitId: 'reports.module.projects-sessions-hub-home-home-tracker-text',
			symbol: 'homeText',
			state: hiddenState,
			evidence: 'examples-cases',
			file: `${hiddenState}.json`
		},
		[
			{ name: 'resolved ask', input: { item: resolvedItem }, output: resolvedQuestion },
			{ name: 'ask without options', input: { item: incompleteItem }, output: incompleteQuestion }
		]
	);
});
