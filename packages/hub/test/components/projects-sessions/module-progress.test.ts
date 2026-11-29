import { expect, test } from 'vitest';
import { mergeHomeSnapshots } from '../../../../reports/src/components/projects-sessions/hub-home/hubHomeMerge';
import { parseLinkedHome } from '../../../src/routes/api/hub-home/homeLivePayload';
import { parseHomePayload } from '../../../src/routes/api/hub-home/homePayload';
import { moduleStatusProjectionFixture } from '../../../../../test/support/moduleStatusProjectionFixture';
import { recordedTracker } from '../../support/recordedTracker';
import { recordedMacAnswer } from '../../support/recordedTrackerMac';

test('linked Home keeps the aggregate, and stored Home strips it', async () => {
	const answer = await recordedMacAnswer(recordedTracker());
	const status = moduleStatusProjectionFixture('2026-11-29T22:00:00.000Z');
	const linked = { ...answer, liveOverview: { ...answer.liveOverview, moduleStatus: status } };
	expect(parseLinkedHome(linked).liveOverview?.moduleStatus).toEqual(status);
	expect(parseHomePayload(linked).liveOverview).toBeUndefined();
	const bad = {
		...linked,
		liveOverview: { ...linked.liveOverview, moduleStatus: { ...status, projects: [] } }
	};
	expect(parseLinkedHome(bad).liveOverview?.moduleStatus).toBeUndefined();
});

test('a second linked computer cannot add a replica to the totals', async () => {
	const answer = await recordedMacAnswer(recordedTracker());
	const status = moduleStatusProjectionFixture('2026-11-29T22:00:00.000Z');
	const reading = { ...answer.liveOverview!, moduleStatus: status };
	const lessComplete = {
		...status,
		asOf: '2026-11-29T22:00:01.000Z',
		projects: status.projects.map((project) => ({ ...project, queueRevisions: [] }))
	};
	const merged = mergeHomeSnapshots([
		{ ...answer, liveOverview: { ...reading, moduleStatus: lessComplete } },
		{ ...answer, liveOverview: reading }
	]);
	expect(merged?.liveOverview?.moduleStatus).toEqual(status);
});
