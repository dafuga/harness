import { expect, test } from 'vitest';
import { overviewSessions } from '../../src/routes/api/tracker-overview/trackerOverviewPolicy';
import { overviewFixture, overviewRequest, snapshot } from '../support/trackerOverviewFixture';

test('an unavailable publish clears the stored snapshot', async () => {
	const f = overviewFixture();
	const bearer = await f.native();
	await f.handle(overviewRequest('PUT', { bearer }, snapshot()));
	expect(
		(await f.handle(overviewRequest('PUT', { bearer }, { status: 'unavailable' }))).status
	).toBe(204);
	expect((await f.handle(overviewRequest('GET', { bearer }))).status).toBe(503);
});

test('no session store means no overview session at all', () => {
	expect(overviewSessions({})).toBeNull();
});
