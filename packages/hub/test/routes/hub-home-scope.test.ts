import { expect, test } from 'vitest';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { OTHER, overviewFixture } from '../support/trackerOverviewFixture';
import { homeRequest } from '../support/hubHomeFixture';

test('the Hub keeps the Work, Personal or Both choice of the owner and of nobody else', async () => {
	const fixture = overviewFixture();
	const serve = (request: Request) => serveHubHome(request, fixture.homeDeps());
	const cookie = await fixture.browser();
	const other = await fixture.browser(OTHER);
	const bearer = await fixture.native();
	const read = async () => (await serve(homeRequest('GET', { cookie }))).json();
	const choose = (body: unknown, method = 'POST', session: object = { cookie }) =>
		serve(homeRequest(method, session, '/scope', body));

	// Until a choice is made, Home shows both.
	expect(await read()).toMatchObject({ granted: true, scope: 'both' });
	expect(await (await choose({ scope: 'personal' })).json()).toEqual({ scope: 'personal' });
	expect(await read()).toMatchObject({ scope: 'personal', controlled: [] });
	expect(await (await choose({ scope: 'work' })).json()).toEqual({ scope: 'work' });
	expect(await read()).toMatchObject({ scope: 'work' });

	// A value that is not a choice, an extra field and another method change nothing.
	for (const body of [{ scope: 'all' }, { scope: 'work', extra: true }, {}, 'work'])
		expect((await choose(body)).status).toBe(400);
	expect((await choose({ scope: 'both' }, 'DELETE')).status).toBe(404);
	expect((await choose({ scope: 'both' }, 'POST', { cookie: other })).status).toBe(404);
	// The Mac app's own session publishes Home; it does not choose for the browser.
	expect((await choose({ scope: 'both' }, 'POST', { bearer })).status).toBe(404);
	expect(await read()).toMatchObject({ scope: 'work' });

	// The session list beside it is kept apart and still answers as before.
	const added = await serve(homeRequest('POST', { cookie }, '/agents', { id: 'harbor' }));
	expect(await added.json()).toEqual({ controlled: ['harbor'] });
	expect(await read()).toMatchObject({ scope: 'work', controlled: ['harbor'] });
});
