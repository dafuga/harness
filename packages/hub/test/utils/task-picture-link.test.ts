import { test, expect, vi } from 'vitest';
import { LinkedReadsService } from '../../src/services/networking-security/LinkedReadsService';
import type { BrowserComputerService } from '../../src/services/networking-security/BrowserComputerService';
import type { BrowserApi } from '../../src/utils/browserApi';
import { mac, task } from '../support/linkedReadsMac';
const key = 'faceba5e' + 'a'.repeat(56);
const document = { markdown: 'Picture', images: { [key]: 'data:image/png;base64,AAAA' } };
function setup() {
	const links = [0, 1].map((index) => ({
		close: vi.fn(),
		readDocument: vi.fn(async () => document),
		request: vi.fn(async (_host: string, _method: string, input: { offset?: number }) => {
			const page = !!input.offset;
			const board = await mac([task(page ? 'later' : 'first')]).ask('homeTasksBoard');
			board.changedAt = new Date((page ? 1 - index : index) * 10000).toISOString();
			for (const part of board.columns) for (const card of part.cards) card.pictureIds = [key];
			return board;
		})
	}));
	const api = {
		get: async () => ({ computers: links.map((_, i) => ({ hostId: String(i), online: true })) })
	} as unknown as BrowserApi;
	const service = new LinkedReadsService(
		api,
		'MOCK',
		(host) => links[Number(host)] as unknown as BrowserComputerService
	);
	async function card(more = false) {
		const result = await service.tasksBoard(
			more ? { column: 'todo', offset: 20, limit: 20 } : undefined
		);
		if (result.state !== 'ready') throw Error('missing board');
		return result.value.columns.flatMap((c) => c.cards)[0];
	}
	return { links, card, service };
}
test('MOCK selects the answering connection for each page and rejects copies and unknown IDs', async () => {
	const { links, card, service } = setup();
	const first = await card();
	const later = await card(true);
	expect(await service.readTaskPicture({ ...first }, key)).toBeNull();
	expect(await service.readTaskPicture(first, key.replace(/a$/, 'b'))).toBeNull();
	expect(await service.readTaskPicture(first, key)).toEqual(document);
	expect(await service.readTaskPicture(later, key)).toEqual(document);
	expect(links[1].readDocument.mock.calls).toEqual([['first', key]]);
	expect(links[0].readDocument.mock.calls).toEqual([['later', key]]);
	service.close();
});
test.each(['refresh', 'close', 'switch', 'failed page'])(
	'MOCK %s invalidates held and pending pictures on the same link',
	async (action) => {
		const { links, card, service } = setup();
		const old = await card();
		let finish!: () => void;
		links[1].readDocument.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = () => resolve(document);
				})
		);
		const pending = service.readTaskPicture(old, key);
		if (action === 'refresh') await card();
		else if (action === 'close') service.close();
		else if (action === 'switch') service.clearTaskPictures();
		else {
			for (const link of links) link.request.mockResolvedValueOnce({ version: 999 });
			await service.tasksBoard({ column: 'todo', offset: 20, limit: 20 });
		}
		finish();
		expect(await pending).toBeNull();
		expect(await service.readTaskPicture(old, key)).toBeNull();
		expect(links[1].readDocument).toHaveBeenCalledTimes(1);
		service.close();
	}
);
