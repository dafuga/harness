/** These states call the unit's label, candidate-name, and hand-session functions. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import {
	trackerHandSession,
	trackerSessionLabel,
	trackerSessionNames
} from '../../src/utils/projects-sessions/trackerSessionNames';

const recorded = {
	unitId: 'function.projects-sessions-tracker-session-names',
	symbol: 'trackerSessionNames',
	evidence: 'examples-cases'
};

test('Builds and truncates an item label', () => {
	const projectLabel = trackerSessionLabel({
		id: 'sample-1',
		title: 'Ship #today',
		project: 'alpha',
		agent: 'beta'
	});
	const fallbackLabel = trackerSessionLabel({ id: 'sample-2', title: 'Ship' });
	const longLabel = trackerSessionLabel({ id: 'sample-3', title: 'A'.repeat(100) });
	expect(projectLabel).toBe('Alpha: Ship today');
	expect(fallbackLabel).toBe('Tracker: Ship');
	expect(longLabel).toHaveLength(80);
	recordExampleCases(
		{
			...recorded,
			state: 'builds-and-truncates-an-item-label',
			file: 'builds-and-truncates-an-item-label.json'
		},
		[
			{
				name: 'Project takes precedence and unsafe hash is removed',
				input: { item: { id: 'sample-1', title: 'Ship #today', project: 'alpha', agent: 'beta' } },
				output: projectLabel
			},
			{
				name: 'Uses Tracker when project and agent are absent',
				input: { item: { id: 'sample-2', title: 'Ship' } },
				output: fallbackLabel
			},
			{
				name: 'Truncates the label to eighty characters',
				input: { item: { id: 'sample-3', title: 'A'.repeat(100) } },
				output: longLabel
			}
		]
	);
});

test('Normalizes candidate names and filters generic owners', () => {
	const names = trackerSessionNames({
		id: 'abc123xyz',
		title: 'Ship  docs',
		owner: '  CODEX ',
		project: 'alpha'
	});
	const output = [...names];
	expect(output).toEqual([
		'abc123xyz',
		'abc123',
		'cos-abc123',
		'cos-abc123xyz',
		'alpha: ship docs'
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'normalizes-candidate-names-and-filters-generic-owners',
			file: 'normalizes-candidate-names-and-filters-generic-owners.json'
		},
		[
			{
				name: 'Keeps normalized item names and excludes generic owner',
				input: {
					item: { id: 'abc123xyz', title: 'Ship  docs', owner: '  CODEX ', project: 'alpha' }
				},
				output
			}
		]
	);
});

test('Matches hand-launched panes and skips managed sessions', () => {
	const item = { id: 'abc123xyz', title: 'Ship docs', project: 'alpha' };
	const handMatch = trackerHandSession(
		[{ session: 'work', window: '  ALPHA:   SHIP DOCS ' }],
		item
	);
	const managedMatch = trackerHandSession(
		[{ session: 'auto-abc123-r4', window: 'Alpha: Ship docs' }],
		item
	);
	const unrelatedMatch = trackerHandSession([{ session: 'work', window: 'unrelated pane' }], item);
	expect(handMatch).toBe(true);
	expect(managedMatch).toBe(false);
	expect(unrelatedMatch).toBe(false);
	recordExampleCases(
		{
			...recorded,
			state: 'matches-hand-launched-panes-and-skips-managed-sessions',
			file: 'matches-hand-launched-panes-and-skips-managed-sessions.json'
		},
		[
			{
				name: 'Matches normalized hand-launched window name',
				input: { windows: [{ session: 'work', window: '  ALPHA:   SHIP DOCS ' }], item },
				output: handMatch
			},
			{
				name: 'Skips launcher managed session',
				input: { windows: [{ session: 'auto-abc123-r4', window: 'Alpha: Ship docs' }], item },
				output: managedMatch
			},
			{
				name: 'Rejects unrelated pane',
				input: { windows: [{ session: 'work', window: 'unrelated pane' }], item },
				output: unrelatedMatch
			}
		]
	);
});
