import { expect, it, vi } from 'vitest';
import { gzipSync } from 'node:zlib';
import { serveProjects } from '../../src/lib/preview/github-explorer/serveProjects';
const commit = 'c'.repeat(40);
const project = {
	id: 'harness',
	name: 'Harness',
	sourceRepository: 'dafuga/harness',
	collaborationCommit: commit
};
const row = { id: 'one', title: 'Sample' };
const packed = gzipSync(
	JSON.stringify({
		commit,
		project,
		overview: { counts: { pages: 1 } },
		lists: { pages: [row], components: [row], factories: [row] },
		details: { 'pages/one': row, 'components/one': row, 'factories/one': row }
	})
).toString('base64');
const snapshot = vi.fn(() => ({ commit, packed, images: { one: 'AQID' } }));
const paths = [
	'projects',
	'harness',
	'harness/parts',
	...['pages', 'components', 'factories'].flatMap((k) => [
		'harness/parts/' + k,
		'harness/parts/' + k + '/one'
	]),
	'harness/images/one'
];
function read(
	path: string,
	id: string | null = 'owner',
	method = 'GET',
	environment = 'staging',
	linked = async (actor: string) => actor === 'owner'
) {
	return serveProjects(
		new Request('https://preview.example/api/preview-explorer/' + path, { method }),
		{ linked, environment, resolve: async () => (id ? { actor: { id } } : null), snapshot }
	);
}
it.each(paths)('protects %s even with a warm catalog', async (path) => {
	const owner = await read(path);
	expect(owner.status).toBe(200);
	expect(owner.headers.get('cache-control')).toContain('no-store');
	snapshot.mockClear();
	for (const [id, status] of [
		[null, 401],
		['another', 403]
	] as const) {
		const result = await read(path, id);
		expect(result.status).toBe(status);
		expect(await result.text()).toBe('');
		expect(result.headers.get('cache-control')).toContain('no-store');
	}
	for (const method of ['HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'])
		expect((await read(path, 'owner', method)).status).toBe(405);
	expect((await read(path, 'owner', 'GET', 'production')).status).toBe(404);
	const failed = await read(path, 'owner', 'GET', 'staging', async () => {
		throw Error('unavailable');
	});
	expect(failed.status).toBe(503);
	expect(await failed.text()).toBe('');
	expect(snapshot).not.toHaveBeenCalled();
});
it('maps the five factory contracts into the corresponding page inputs', async () => {
	expect(await (await read('projects')).json()).toEqual({ projects: [project] });
	expect(await (await read('harness')).json()).toEqual({ project });
	expect(await (await read('harness/parts')).json()).toEqual({
		commit,
		overview: { counts: { pages: 1 } }
	});
	for (const kind of ['pages', 'components', 'factories']) {
		const path = 'harness/parts/' + kind;
		expect(await (await read(path)).json()).toEqual({
			[kind === 'factories' ? 'factories' : 'parts2']: [row]
		});
		expect(await (await read(path + '/one')).json()).toEqual({ part: row });
	}
});
it.each([
	'projects?ref=private',
	'other',
	'harness/parts/pages/not-found',
	'harness/parts/pages/constructor',
	'harness/images/__proto__',
	'harness/parts/pages/one%2ftwo',
	'harness/parts/widgets'
])('refuses %s', async (path) => {
	expect((await read(path)).status).toBe(404);
});

it('checks the session account again after unlinking, even with a warm cache', async () => {
	const linked = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
	const request = () => read('projects', 'other-linked-user', 'GET', 'staging', linked);
	expect((await request()).status).toBe(200);
	expect((await request()).status).toBe(403);
	expect(linked.mock.calls).toEqual([['other-linked-user'], ['other-linked-user']]);
});

import { picturePath, verifiedPng } from '../../src/lib/preview/github-explorer/publicPictures';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

it('only maps reviewed public pictures to their registered parts', () => {
	expect(picturePath('components', 'hub.component.account-menu')).toMatch(
		/after--hub-menu--phone\.png$/
	);
	expect(picturePath('pages', 'hub.page.root')).toMatch(/after--home--laptop\.png$/);
	expect(picturePath('components', 'constructor')).toBe('');
	expect(picturePath('components', 'unmapped')).toBe('');
});
it('checks the exact public LFS object, never substituting another capture', () => {
	const root = mkdtempSync(join(tmpdir(), 'preview-picture-'));
	try {
		const png = Buffer.from('89504e470d0a1a0a01', 'hex');
		const hash = createHash('sha256').update(png).digest('hex');
		const pointer = Buffer.from(
			'version https://git-lfs.github.com/spec/v1\noid sha256:' +
				hash +
				'\nsize ' +
				png.length +
				'\n'
		);
		expect(verifiedPng(pointer, root)).toBeUndefined();
		const dir = join(root, hash.slice(0, 2), hash.slice(2, 4));
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, hash), png);
		expect(verifiedPng(pointer, root)).toEqual(png);
		writeFileSync(join(dir, hash), Buffer.from('89504e470d0a1a0a02', 'hex'));
		expect(() => verifiedPng(pointer, root)).toThrow('hash mismatch');
		expect(() => verifiedPng(Buffer.from('wrong format'), root)).toThrow('Invalid public PNG');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
