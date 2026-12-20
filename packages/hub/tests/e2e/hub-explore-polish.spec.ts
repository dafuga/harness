import { expect, test } from '../../../../test/support/browserTest';

test('retired standalone Hub screens have no page or redirect', async ({ request }) => {
	for (const path of [
		'/explore',
		'/devices',
		'/tracker-overview',
		'/x-feed',
		'/projects/sample/members',
		'/projects/sample/designs',
		'/projects/sample/harness/pages',
		'/invite/sample/invite'
	]) {
		const response = await request.get(path, { maxRedirects: 0 });
		expect(response.status(), path).toBe(404);
	}
});
