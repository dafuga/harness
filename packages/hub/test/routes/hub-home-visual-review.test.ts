import { expect, test } from 'vitest';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { OTHER, overviewFixture } from '../support/trackerOverviewFixture';
import { homeRequest } from '../support/hubHomeFixture';
test('only the owner browser can decide a visual difference', async () => {
	const f = overviewFixture();
	const owner = await f.browser(),
		other = await f.browser(OTHER),
		bearer = await f.native();
	const call = (session: { cookie?: string; bearer?: string }) =>
		serveHubHome(
			homeRequest('PUT', session, '?visual-review', { key: 'a'.repeat(64), action: 'approve' }),
			f.homeDeps()
		);
	expect((await call({})).status).toBe(404);
	expect((await call({ cookie: other })).status).toBe(404);
	expect((await call({ bearer })).status).toBe(400);
	expect((await call({ cookie: owner })).status).toBe(409);
});
