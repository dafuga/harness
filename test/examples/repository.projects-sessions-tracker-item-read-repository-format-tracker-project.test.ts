import type { TrackerProjectStatus } from '../../src/repositories/projects-sessions/TrackerItemReadRepository.types';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { formatTrackerProject } from '../../src/repositories/projects-sessions/tracker-item-read-repository/formatTrackerProject';

const unitId = 'repository.projects-sessions-tracker-item-read-repository-format-tracker-project';

const meta = (state: string) => ({
	unitId,
	symbol: 'formatTrackerProject',
	state,
	evidence: 'examples-cases',
	file: `${state}.json`
});

test('Renders counts and says when there is no ETA or note', () => {
	const project: TrackerProjectStatus = {
		project: 'harness',
		in_progress: 2,
		blocked: 1,
		open: 3,
		phase4_workers: { in_progress: 0, blocked: 0, open: 0, total: 0 }
	};
	const line = formatTrackerProject(project);

	expect(line).toBe('  - harness: 2 in progress, 1 blocked, 3 open · no ETA or note');
	recordExampleCases(meta('counts-only-without-eta-or-note'), [
		{ name: 'project with counts and no ETA or note', input: project, output: line }
	]);
});

test('Renders Phase 4 workers, an overdue ETA and the latest note', () => {
	const project: TrackerProjectStatus = {
		project: 'harness',
		in_progress: 2,
		blocked: 1,
		open: 3,
		phase4_workers: { in_progress: 1, blocked: 0, open: 1, total: 2 },
		eta: { id: 'abcdef123', due: '2026-12-01 10:00', overdue: true },
		latest_note: { id: 'xyz789abc', at: '2026-11-28T09:00:00Z', text: 'Shipped  the\nfix' }
	};
	const line = formatTrackerProject(project);

	expect(line).toBe(
		'  - harness: 2 in progress, 1 blocked, 3 open (incl. 2 Phase 4 workers: 1 in progress, 0 blocked, 1 open) · ETA 2026-12-01 10:00 [abcdef] (overdue) · latest 2026-11-28 [xyz789]: Shipped the fix'
	);
	recordExampleCases(meta('eta-note-and-phase4-workers'), [
		{
			name: 'project with Phase 4 workers, overdue ETA and multi-line note',
			input: project,
			output: line
		}
	]);
});

test('Clips a long latest note to 120 characters', () => {
	const project: TrackerProjectStatus = {
		project: 'harness',
		in_progress: 0,
		blocked: 0,
		open: 0,
		phase4_workers: { in_progress: 0, blocked: 0, open: 0, total: 0 },
		latest_note: { id: 'n1', at: '2026-11-28T09:00:00Z', text: 'a'.repeat(200) }
	};
	const line = formatTrackerProject(project);
	const clipped = `${'a'.repeat(119)}…`;

	expect(line.endsWith(`: ${clipped}`)).toBe(true);
	recordExampleCases(meta('long-note-is-clipped'), [
		{ name: 'project with a 200-character latest note and no ETA', input: project, output: line }
	]);
});
