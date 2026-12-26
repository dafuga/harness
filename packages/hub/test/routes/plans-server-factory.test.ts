import { afterEach, expect, test, vi } from 'vitest';
import { PlansServerFactory } from '../../src/lib/factories/PlansServerFactory';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { homeRequest } from '../support/hubHomeFixture';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';

afterEach(() => {
	vi.restoreAllMocks();
});

test('Home authenticates and scopes reads before invoking the plans factory', async () => {
	const hub = overviewFixture();
	const document = vi.spyOn(PlansServerFactory.prototype, 'readDocument');
	const design = vi.spyOn(PlansServerFactory.prototype, 'readDesign');
	const get = (path: string, session: { cookie?: string; bearer?: string }) =>
		serveHubHome(homeRequest('GET', session, path), hub.homeDeps());
	const outsider = { cookie: await hub.browser(OTHER) };
	const scoped = { bearer: await hub.native(OWNER, 'project:other') };
	const native = { bearer: await hub.native() };
	const browser = { cookie: await hub.browser() };
	const doc = '/doc?id=' + 'a'.repeat(64);
	const canvas = '/design?id=' + 'b'.repeat(64);
	for (const path of [doc, canvas]) {
		expect((await get(path, {})).status).toBe(404);
		expect((await get(path, outsider)).status).toBe(404);
		expect((await get(path, scoped)).status).toBe(404);
	}
	expect(document).not.toHaveBeenCalled();
	expect(design).not.toHaveBeenCalled();
	expect((await get(doc, native)).status).toBe(404);
	expect((await get(doc, browser)).status).toBe(404);
	expect((await get(canvas, native)).status).toBe(503);
	expect(document).toHaveBeenCalledTimes(2);
	expect(design).toHaveBeenCalledOnce();
});

test('malformed attachment queries never touch storage', async () => {
	const hub = overviewFixture();
	const cookie = await hub.browser();
	const read = vi.spyOn(hub.bucket, 'get');
	for (const path of ['/doc?id=bad', '/design?id=' + 'a'.repeat(64) + '&id=other']) {
		const response = await serveHubHome(homeRequest('GET', { cookie }, path), hub.homeDeps());
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: 'invalid-input' });
	}
	expect(read).not.toHaveBeenCalled();
});
