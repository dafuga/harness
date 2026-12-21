import { expect, test } from 'vitest';
import {
	LandFailedError,
	landPullRequest
} from '../../../src/workflows/projects-sessions/landPullRequest';
import { createMockLandDeps, mergeSha } from './land.fixture';

const page = 'page-AgentsPage-loading-phone';
const row = { id: page, elapsedMs: 5, match: 81, error: 'Prototype target not reached' };

test('units already failing on main are reported and the PR still lands', async () => {
	const mock = createMockLandDeps({
		receipt: {
			passed: true,
			rows: [row],
			gate: { blocking: [], known: [{ id: page, reason: row.error, match: 81, baseMatch: 81 }] }
		}
	});
	const result = await landPullRequest({ pr: 42, item: 'demo' }, mock.deps);
	expect(result).toMatchObject({ mergeSha, knownFailures: 1, historyUpdated: true });
	expect(mock.notes[0]?.text).toContain('1 already failing on main, none worse');
});

test('only the units this PR made worse appear in the failure note', async () => {
	const other = { ...row, id: 'page-HomePage-default-phone' };
	const mock = createMockLandDeps({
		receipt: {
			passed: false,
			rows: [row, other],
			gate: {
				blocking: [{ id: page, reason: 'Scores lower than main', match: 81, baseMatch: 84.5 }],
				known: [{ id: other.id, reason: row.error }]
			}
		}
	});
	const landing = landPullRequest({ pr: 42, item: 'demo', targets: ['PlansPage'] }, mock.deps);
	await expect(landing).rejects.toThrow(LandFailedError);
	expect(mock.units.runUnits).toHaveBeenCalledWith(
		expect.objectContaining({ targets: ['PlansPage'] })
	);
	expect(mock.git.mergePull).not.toHaveBeenCalled();
	expect(mock.notes[0]?.text).toContain('Scores lower than main (main 84.50%)');
	expect(mock.notes[0]?.text).not.toContain('HomePage');
});
