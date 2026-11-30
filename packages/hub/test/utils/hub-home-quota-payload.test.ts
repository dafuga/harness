import { expect, test } from 'vitest';
import { mergeHomeSnapshots } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeMerge';
import { parseHomePayload } from '../../src/routes/api/hub-home/homePayload';
import { parseLinkedHome } from '../../src/routes/api/hub-home/homeLivePayload';
import { recordedTracker } from '../support/recordedTracker';
import { macAnswer } from '../../tests/e2e/hub-home-live-fixture';
import { usageReports } from '../../tests/e2e/hub-home-usage-fixture';

test('usage counts travel only on the linked answer, and answers from two computers combine', async () => {
	const tracker = recordedTracker();
	const quotaUsage = usageReports(Date.parse(tracker.recordedAt), 'c0nxdqvtqw');
	const answer = { ...(await macAnswer(tracker)), quotaUsage };

	expect(parseLinkedHome(answer)).toMatchObject({ quotaUsage });
	expect(parseHomePayload(answer)).not.toHaveProperty('quotaUsage');
	const unreadable = parseLinkedHome({ ...answer, quotaUsage: [{ node: 'one', usage: 'text' }] });
	expect(unreadable).not.toHaveProperty('quotaUsage');
	expect(unreadable).toHaveProperty('liveOverview');

	const [first, second] = [quotaUsage.slice(0, 1), quotaUsage.slice(1)].map((reports) =>
		parseLinkedHome({ ...answer, quotaUsage: reports })
	);
	expect(mergeHomeSnapshots([first, second] as never)?.quotaUsage).toEqual(quotaUsage);
});
