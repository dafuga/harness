import { expect, test } from 'vitest';
import { actor, commit, outsider, project, projectionFixture } from '../support/projectionFixture';

const encode = (text: string) => new TextEncoder().encode(text);
const board = '<meta name="artboard-size" content="390x844"><p>Cards</p>';
function fixture() {
	const f = projectionFixture();
	const add = (path: string, text: string) => f.files.set(path, encode(text));
	add(
		'designs/cards/canvas.json',
		JSON.stringify({
			schemaVersion: 1,
			title: 'Cards',
			artboards: [
				{ file: 'Phone.html', title: 'Phone' },
				{ file: 'Gone.html', title: 'Gone' },
				{ file: 'Huge.html', title: 'Huge' }
			]
		})
	);
	add('designs/cards/Phone.html', board);
	add('designs/cards/Huge.html', board + ' '.repeat(600_000));
	add('designs/broken/canvas.json', '{');
	add('designs/cards/notes/canvas.json', '{');
	return f;
}
const query = { branch: 'feat/a/b', commit: null, canvas: null as string | null };

test('lists the branch tip canvases and reads the asked one; a broken one hides nothing', async () => {
	const f = fixture();
	const corruptPath = 'designs/blob-corrupt/canvas.json';
	f.files.set(corruptPath, encode('{}'));
	const raw = f.source.raw;
	f.source.raw = (repo, input) =>
		input.path === corruptPath ? Promise.resolve(encode('wrong blob')) : raw(repo, input);
	const page = await f.projection.designs(actor, project.id, { ...query, canvas: 'cards' });
	expect(page).toMatchObject({ commit, branch: 'feat/a/b', branches: ['feat/a/b'] });
	expect(page.canvases).toEqual([
		{ name: 'blob-corrupt', title: 'blob-corrupt (unreadable canvas.json)', artboards: 0 },
		{ name: 'broken', title: 'broken (unreadable canvas.json)', artboards: 0 },
		{ name: 'cards', title: 'Cards', artboards: 3 }
	]);
	expect(page.canvas?.boards.map((b) => [b.file, b.width, b.problem])).toEqual([
		['Phone.html', 390, null],
		['Gone.html', 1440, 'The artboard file is missing.'],
		['Huge.html', 1440, 'The artboard file is larger than 512 KB.']
	]);
	expect(page.canvas?.boards[0].html).toBe(board);
	const byDefault = await f.projection.designs(actor, project.id, query);
	expect(byDefault).toEqual(page);
	await expect(
		f.projection.designs(actor, project.id, { ...query, canvas: 'broken' })
	).rejects.toMatchObject({ code: 'artifact-corrupt' });
	await expect(
		f.projection.designs(actor, project.id, { ...query, canvas: 'blob-corrupt' })
	).rejects.toMatchObject({ code: 'artifact-corrupt' });
	f.source.raw = (repo, input) =>
		input.path === corruptPath
			? Promise.reject(Object.assign(new Error('Blob integrity error'), { code: 'blob-integrity' }))
			: raw(repo, input);
	expect(await f.projection.designs(actor, project.id, query)).toEqual(page);
	f.source.raw = (repo, input) =>
		input.path === corruptPath ? Promise.reject(new Error('Source unavailable')) : raw(repo, input);
	await expect(f.projection.designs(actor, project.id, query)).rejects.toThrow(
		'Source unavailable'
	);
});

test('membership is checked before any canvas is read', async () => {
	const f = fixture();
	await f.projection.designs(actor, project.id, { ...query, canvas: 'cards' });
	await expect(
		f.projection.designs(outsider, project.id, { ...query, canvas: 'cards' })
	).rejects.toThrow();
});

test('the endpoint refuses bad input and answers unknown names as not found', async () => {
	const f = fixture();
	const get = async (search: string) => {
		const url = `https://hub.test/api/projects/${project.id}/designs${search}`;
		const response = await f.controller.handle(new Request(url));
		return [response.status, await response.json()];
	};
	expect((await get('?branch=feat%2Fa%2Fb&canvas=cards'))[0]).toBe(200);
	expect(await get('?canvas=..%2Fsecret')).toEqual([400, { error: 'invalid-input' }]);
	expect(await get('?commit=HEAD')).toEqual([400, { error: 'invalid-input' }]);
	expect(await get('?canvas=nope')).toEqual([404, { error: 'not-found' }]);
	expect(await get('?branch=gone')).toEqual([404, { error: 'not-found' }]);
	f.setActor(null);
	expect((await get(''))[0]).toBe(401);
});

test('an attached canvas reads its commit from the member project without listing branches', async () => {
	const f = fixture();
	const pinned = 'd'.repeat(40);
	const resolved: string[] = [];
	const resolve = f.source.resolve;
	f.source.resolve = (repository, ref) => {
		resolved.push(ref);
		return resolve(repository, ref);
	};
	f.source.branches = async () => {
		throw new Error('A pinned attachment needs no branch');
	};
	await expect(
		f.projection.attachedCanvas(outsider, 'fixture/harness', pinned, 'cards')
	).rejects.toMatchObject({ code: 'not-found' });
	expect(resolved).toEqual([]);
	const canvas = await f.projection.attachedCanvas(actor, 'fixture/harness', pinned, 'cards');
	expect(resolved).toEqual([pinned]);
	expect(canvas.boards[0]).toMatchObject({ title: 'Phone', html: board });
});
