import { expect, test, vi } from 'vitest';
import { LinkedHomeService } from '../../../src/services/networking-security/LinkedHomeService';
import type { BrowserComputerService } from '../../../src/services/networking-security/BrowserComputerService';
import type { BrowserApi } from '../../../src/utils/browserApi';
import { RemoteFailure } from '../../../../remote/src/index';

const ready = {
	overview: { status: 'ready', projects: [], machines: [], liveSessions: 0 },
	agents: [],
	plans: [],
	scheduled: [],
	providers: { routines: null, quota: null }
};

function api(computers: { hostId: string; name: string; online: boolean }[] | 'disabled') {
	return {
		get: vi.fn(async () => {
			if (computers === 'disabled')
				throw Object.assign(new Error('off'), { code: 'remote-disabled' });
			return { computers };
		})
	} as unknown as BrowserApi;
}

function link(answer: () => Promise<unknown>) {
	return { home: vi.fn(answer), close: vi.fn() } as unknown as BrowserComputerService;
}

test('every online linked computer is read without a click, and offline ones are only counted', async () => {
	const at = '2026-11-30T00:00:00.000Z';
	const history = Array.from({ length: 20 }, (_, index) => ({
		id: `note-${index}`,
		text: `Message ${index}`,
		from: 'you',
		at
	}));
	const question = { id: 'question', text: 'Is this ready?', from: 'agent', at };
	const one = link(async () => ({
		...ready,
		agents: [
			{
				id: 'cos',
				name: 'Chief of Staff',
				state: 'needs-you',
				itemId: 'item-1',
				task: 'Review',
				machine: null,
				model: null,
				since: at,
				question: question.text,
				messages: [...history, question]
			}
		]
	}));
	const links = new Map([['a'.repeat(64), one]]);
	const service = new LinkedHomeService(
		api([
			{ hostId: 'a'.repeat(64), name: 'Primary', online: true },
			{ hostId: 'b'.repeat(64), name: 'MB2', online: false }
		]),
		'actor',
		(hostId) => links.get(hostId) as BrowserComputerService
	);
	const result = await service.read();
	expect(result).toMatchObject({ linked: 2, answered: 1 });
	expect(result.snapshot?.overview).toMatchObject({ liveSessions: 0 });
	expect(result.snapshot?.agents[0]?.messages).toEqual([...history.slice(1), question]);
});

test('the connection of a computer is kept for the next read and closed with the page', async () => {
	const one = link(async () => ready);
	const create = vi.fn(() => one);
	const service = new LinkedHomeService(
		api([{ hostId: 'a'.repeat(64), name: 'Primary', online: true }]),
		'actor',
		create
	);
	await service.read();
	await service.read();
	expect(create).toHaveBeenCalledTimes(1);
	expect(one.home).toHaveBeenCalledTimes(2);
	service.close();
	expect(one.close).toHaveBeenCalled();
	expect(await service.read()).toMatchObject({ answered: 0, snapshot: null });
});

test('a computer that fails or sends a malformed view is dropped and tried again next time', async () => {
	const bad = link(async () => ({ agents: 'nope' }));
	const good = link(async () => ready);
	const create = vi.fn().mockReturnValueOnce(bad).mockReturnValueOnce(good);
	const service = new LinkedHomeService(
		api([{ hostId: 'a'.repeat(64), name: 'Primary', online: true }]),
		'actor',
		create
	);
	expect(await service.read()).toMatchObject({ linked: 1, answered: 0, snapshot: null });
	expect(bad.close).toHaveBeenCalled();
	expect(await service.read()).toMatchObject({ linked: 1, answered: 1 });
});

test('an account with no linked computer, or with remote access off, reads as none linked', async () => {
	for (const computers of [[], 'disabled' as const]) {
		const service = new LinkedHomeService(api(computers), 'actor', () => {
			throw new Error('unused');
		});
		expect(await service.read()).toEqual({ linked: 0, answered: 0, snapshot: null });
	}
});

function snapshotWithDocument(itemId: string, id: string) {
	return {
		...ready,
		openAsks: [
			{
				itemId,
				agentId: 'cos',
				agentName: 'Chief of Staff',
				title: 'Review',
				question: 'Approve the spec?',
				options: [
					{ label: 'Approve', effect: '', recommended: true },
					{ label: 'Hold', effect: '' }
				],
				since: '2026-11-27T00:00:00.000Z',
				attachments: [{ id, kind: 'spec', title: 'Review', bytes: 8 }]
			}
		]
	};
}

test('an ask document is read only from its linked computers while Home is open', async () => {
	const id = 'c'.repeat(64);
	const itemId = 'review001';
	const document = { markdown: '# Review' };
	const listed = snapshotWithDocument(itemId, id);
	const readDocument = vi.fn(async () => document);
	const unrelated = vi.fn(async () => document);
	const unavailable = vi.fn(async () => {
		throw new RemoteFailure('method-denied');
	});
	const computers = ['a', 'b', 'c'].map((key) => ({
		hostId: key.repeat(64),
		name: key,
		online: true
	}));
	const connections = [
		Object.assign(
			link(async () => ready),
			{ readDocument: unrelated }
		),
		Object.assign(
			link(async () => listed),
			{ readDocument: unavailable }
		),
		Object.assign(
			link(async () => listed),
			{ readDocument }
		)
	];
	const service = new LinkedHomeService(
		api(computers),
		'actor',
		(hostId) => connections[computers.findIndex((computer) => computer.hostId === hostId)]
	);
	await service.read();
	expect(await service.readDocument('d'.repeat(64))).toBeNull();
	expect(await service.readDocument(id)).toEqual(document);
	expect(unavailable).toHaveBeenCalledExactlyOnceWith(itemId, id);
	expect(readDocument).toHaveBeenCalledExactlyOnceWith(itemId, id);
	expect(unrelated).not.toHaveBeenCalled();
	service.close();
	expect(await service.readDocument(id)).toBeNull();
	expect(readDocument).toHaveBeenCalledTimes(1);
});

test('schedule writes target a linked computer with current job or reminder data', async () => {
	const version = '2026-12-21T10:00:00.000Z';
	const job = {
		id: 'job001',
		title: 'Check tickets',
		at: version,
		agent: null,
		machine: null,
		source: 'tracker',
		recurring: true,
		paused: false,
		jobVersion: version
	};
	const chat = vi.fn(async () => ({ status: 'sent' }));
	const connection = Object.assign(
		link(async () => ({ ...ready, scheduled: [job], reminders: [] })),
		{ chat }
	);
	const service = new LinkedHomeService(
		api([{ hostId: 'a'.repeat(64), name: 'Mac', online: true }]),
		'actor',
		() => connection
	);
	await service.read();
	const base = { id: crypto.randomUUID(), agentId: 'cos', question: null, text: 'Schedule' };
	const message = {
		...base,
		kind: 'job-pause' as const,
		itemId: job.id,
		jobVersion: version
	};
	expect(await service.chat({ ...message, jobVersion: '2026-12-20T10:00:00.000Z' })).toBeNull();
	expect(await service.chat(message)).toMatchObject({ status: 'sent' });
	const reminder = {
		...base,
		kind: 'reminder-create' as const,
		itemId: 'new:work',
		armed: version
	};
	expect(await service.chat(reminder)).toMatchObject({ status: 'sent' });
	expect(chat).toHaveBeenCalledTimes(2);
	service.close();
});
