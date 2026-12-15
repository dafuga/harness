import { expect, test, vi } from 'vitest';
import { mac, task, question } from '../support/linkedReadsMac';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { readLocalAttachment } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/readLocalAttachment';
import { parseTasksBoard } from '../../src/routes/api/hub-home/linkedReadPayload';
import { createTasksLive, type TasksClient } from '../../src/lib/preview/tasks-live';

const key = 'faceba5e' + '1'.repeat(56);
const jpeg = 'data:image/jpeg;base64,/9j/2Q==';
const document = { markdown: 'Picture', images: { [key]: jpeg } };

async function sample() {
	const { fetcher } = mac([
		task('photo', question),
		task('plain'),
		task('hidden', { agent: 'personal' }),
		task('family', { agent: 'family' }),
		task('secret', { sensitive: true }),
		task('gone', { deleted: true }),
		task('ignored', { status: 'ignored' })
	]);
	const listing = vi.fn();
	const local = (async (target: string) => {
		if (target.endsWith('/attachments/pictures')) {
			listing(target);
			return Response.json({ photo: [key], hidden: [key] });
		}
		if (target.endsWith('/items/photo/attachments/picture-' + key)) return Response.json(document);
		return fetcher(target);
	}) as typeof fetch;
	const raw = await createHomeReads(local).homeTasksBoard({ version: 1 });
	const value = parseTasksBoard(raw)!;
	const read = vi.fn(async (_card: unknown, _key: string) =>
		readLocalAttachment({ itemId: 'photo', id: key }, local, 'open-ask')
	);
	const client: TasksClient = {
		tasksBoard: async () => ({ state: 'ready', linked: 1, answered: 1, value }),
		taskDetail: vi.fn(),
		openAsks: vi.fn(),
		send: vi.fn(),
		readTaskPicture: read
	};
	const live = createTasksLive(client, String);
	await live.refresh();
	const cards = live.board!.columns.flatMap((c) => c.cards);
	return {
		live,
		value,
		listing,
		read,
		cards,
		pictures: cards.find((c) => c.id === 'photo')!.pictures!
	};
}

test('MOCK visible set has zero missing or extra cards and listing contains no private IDs or bytes', async () => {
	const { value, listing, read, cards, pictures } = await sample();
	expect(cards.map((c) => c.id).sort()).toEqual(['photo', 'plain']);
	expect(listing.mock.calls[0][0].split('/items/')[1].split('/')[0].split(',').sort()).toEqual([
		'photo',
		'plain'
	]);
	expect(JSON.stringify(value)).not.toContain('base64');
	expect(cards.find((c) => c.id === 'plain')).not.toHaveProperty('pictures');
	expect(read).not.toHaveBeenCalled();
	expect(await pictures.read(0)).toBe(jpeg);
	expect(read.mock.calls[0][0]).toBe(
		value.columns.flatMap((c) => c.cards).find((c) => c.row.itemId === 'photo')
	);
});

test('MOCK rejects external images, stale loads, invalid indices and reads after signout', async () => {
	const { live, read, pictures } = await sample();
	expect(await pictures.read(1)).toBeNull();
	expect(read).not.toHaveBeenCalled();
	read.mockResolvedValueOnce({ markdown: 'Picture', images: { [key]: 'https://example.invalid' } });
	expect(await pictures.read(0)).toBeNull();
	const pending = pictures.read(0);
	await live.refresh();
	expect(await pending).toBeNull();
	expect(await pictures.read(0)).toBeNull();
	const next = live.board!.columns.flatMap((c) => c.cards).find((c) => c.id === 'photo')!.pictures!;
	live.signOut();
	expect(await next.read(0)).toBeNull();
	expect(read).toHaveBeenCalledTimes(2);
});
