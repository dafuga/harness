import { expect, test } from 'vitest';
import { nativeCatalogResponse, projectCatalog } from '../../src/lib/factories/PartsServerFactory.explore';
import { GET } from '../../src/routes/api/projects/[project]/catalog/+server';
const owner = 'owner';
const grant = { actor: { id: owner }, kind: 'native', resource: 'projects' };
function request(project = 'harness', file?: string, query = '', method = 'GET') {
	const suffix = file ? '/' + file : '';
	return {
		request: new Request(
			'https://hub.example/api/projects/' + project + '/catalog' + suffix + query,
			{ method }
		),
		params: { project, file }
	};
}
test('native catalog uses owner project grant even in local development', async () => {
	expect((await GET(request())).status).toBe(404);
	for (const session of [
		null,
		{ ...grant, actor: { id: 'other' } },
		{ ...grant, kind: 'browser' },
		{ ...grant, resource: 'vault' }
	])
		expect((await nativeCatalogResponse(request(), owner, session)).status).toBe(404);
	const response = await nativeCatalogResponse(request(), owner, grant);
	expect(response.status).toBe(200);
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	const shared = projectCatalog();
	const body = (await response.json()) as ReturnType<typeof projectCatalog>;
	expect(body.counts).toEqual(shared.counts);
	expect(body.pages.map((row: { name: string }) => row.name)).toEqual(
		shared.pages.map((page) => page.name)
	);
	expect(body.factories.some((f: { name: string }) => f.name === 'PlatformsFactory')).toBe(true);
});
test('never serves other projects, unlisted files, query variants or writes', async () => {
	for (const event of [
		request('other'),
		request('harness', '../secret.png'),
		request('harness', 'absent.png'),
		request('harness', 'file.svg'),
		request('harness', undefined, '?override=1'),
		request('harness', undefined, '', 'POST')
	])
		expect((await nativeCatalogResponse(event, owner, grant)).status).toBe(404);
});
