import { expect, test, vi } from 'vitest';
import { LinkedReadsService } from '../../../src/services/networking-security/LinkedReadsService';
import type { BrowserComputerService } from '../../../src/services/networking-security/BrowserComputerService';
import type { BrowserApi } from '../../../src/utils/browserApi';
import type { HomeChatInput } from '../../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { RemoteFailure } from '../../../../remote/src/index';

const at = '2026-12-14T09:00:00.000Z';
const ask = (itemId: string, since = at) => ({
	itemId,
	agentId: 'harness',
	agentName: 'harness',
	title: 'Invented task',
	question: `Invented question ${itemId}?`,
	options: [
		{ label: 'Yes', effect: 'Go on', recommended: true },
		{ label: 'No', effect: 'Stop' }
	],
	since
});
const answer = (asks: object[], total = asks.length) => ({
	version: 1,
	status: 'ready',
	readAt: at,
	total,
	asks
});
const message = (itemId: string, change: Partial<HomeChatInput> = {}) =>
	({
		id: '7b0f3f0e-6f0a-4c67-9d52-0d4f9f6a3c11',
		agentId: 'harness',
		itemId,
		kind: 'answer',
		question: `Invented question ${itemId}?`,
		text: 'Yes',
		option: 1,
		...change
	}) as HomeChatInput;

function links(
	answers: (() => Promise<unknown>)[],
	listed: boolean[] | Error = answers.map(() => true)
) {
	const made = answers.map((read) => ({
		request: vi.fn(read),
		chat: vi.fn(async (input: object) => ({ ...input, status: 'sent' }) as unknown),
		close: vi.fn()
	}));
	const id = (index: number) => String(index).repeat(64);
	const get = vi.fn(async () => {
		if (listed instanceof Error) throw listed;
		return {
			computers: listed.map((online, index) => ({
				hostId: id(index),
				name: `Mac ${index}`,
				online
			}))
		};
	});
	const create = vi.fn(
		(hostId: string) => made[Number(hostId[0])] as unknown as BrowserComputerService
	);
	const service = new LinkedReadsService({ get } as unknown as BrowserApi, 'actor', create);
	return { service, made, create, get };
}

const failure =
	(code: RemoteFailure['code']): (() => Promise<unknown>) =>
	async () => {
		throw new RemoteFailure(code);
	};

test('open questions come from one small request, never from the Home view', async () => {
	const { service, made } = links([async () => answer([ask('one')])]);
	expect(await service.openAsks()).toEqual({
		state: 'ready',
		linked: 1,
		answered: 1,
		value: { asks: [ask('one')], total: 1, unreadable: 0, readAt: at }
	});
	expect(made[0].request).toHaveBeenCalledExactlyOnceWith(
		'0'.repeat(64),
		'homeOpenAsks',
		{ version: 1 },
		expect.any(Function)
	);
});

const off = Object.assign(new Error('off'), { code: 'remote-disabled' });
test.each([
	['not-connected', [], off],
	['list-unreadable', [], new Error('down')],
	['none-linked', [], []],
	['no-answer', [failure('offline')], [false]],
	['no-answer', [failure('deadline')], [true]],
	['no-answer', [async () => ({ nonsense: true })], [true]],
	['update-app', [failure('unknown-method')], [true]],
	['update-app', [failure('method-denied')], [true]],
	['update-page', [async () => ({ version: 2, status: 'ready' })], [true]],
	['tracker-unreadable', [async () => ({ version: 1, status: 'unavailable' })], [true]]
] as [string, (() => Promise<unknown>)[], boolean[] | Error][])(
	'says %s instead of an empty list',
	async (state, answers, listed) => {
		expect(await links(answers, listed).service.openAsks()).toEqual({ state });
	}
);

test('two computers are one list, and one that does not answer hides nothing', async () => {
	const newer = '2026-12-14T10:00:00.000Z';
	const both = links([
		async () => answer([ask('b'), ask('a', newer)]),
		async () => answer([ask('b')])
	]);
	expect(await both.service.openAsks()).toMatchObject({
		answered: 2,
		value: { total: 2, asks: [{ itemId: 'b' }, { itemId: 'a' }] }
	});
	const one = links([async () => answer([ask('a')]), failure('offline')]);
	expect(await one.service.openAsks()).toMatchObject({
		state: 'ready',
		linked: 2,
		answered: 1,
		value: { total: 1 }
	});
});

test('a connection is kept for the next read, replaced after a failure and closed at the end', async () => {
	let working = true;
	const { service, made, create } = links([
		async () => (working ? answer([]) : failure('offline')())
	]);
	await Promise.all([service.openAsks(), service.openAsks()]);
	expect(made[0].request).toHaveBeenCalledTimes(1);
	await service.openAsks();
	expect(create).toHaveBeenCalledTimes(1);
	working = false;
	expect(await service.openAsks()).toEqual({ state: 'no-answer' });
	expect(made[0].close).toHaveBeenCalledTimes(1);
	working = true;
	expect(await service.openAsks()).toMatchObject({ state: 'ready' });
	expect(create).toHaveBeenCalledTimes(2);
	service.close();
	expect(made[0].close).toHaveBeenCalledTimes(2);
	expect(await service.openAsks()).toEqual({ state: 'no-answer' });
	expect(create).toHaveBeenCalledTimes(2);
});

test('an answer goes only to a computer that showed the question', async () => {
	const { service, made } = links([async () => answer([ask('a')]), async () => answer([ask('b')])]);
	expect(await service.send(message('b'))).toBeNull();
	await service.openAsks();
	expect(await service.send(message('b'))).toEqual({ id: message('b').id, status: 'sent' });
	expect(made[0].chat).not.toHaveBeenCalled();
	expect(made[1].chat).toHaveBeenCalledExactlyOnceWith(message('b'));
	expect(await service.send(message('b', { question: 'Another question?' }))).toBeNull();
});

test('a message to Chief of Staff can go to any computer that answered', async () => {
	const { service, made } = links([async () => answer([])]);
	await service.openAsks();
	const note = message('cos', {
		agentId: 'cos',
		kind: 'message',
		question: null,
		option: undefined,
		text: 'Invented message'
	});
	expect(await service.send(note)).toMatchObject({ status: 'sent' });
	expect(made[0].chat).toHaveBeenCalledTimes(1);
});

test('a lost reply is unconfirmed and is never sent a second time', async () => {
	const { service, made } = links([async () => answer([ask('a')]), async () => answer([ask('a')])]);
	await service.openAsks();
	made[0].chat.mockRejectedValue(new RemoteFailure('deadline'));
	expect(await service.send(message('a'))).toEqual({ id: message('a').id, status: 'unconfirmed' });
	expect(made[1].chat).not.toHaveBeenCalled();
});

test('an answer the Mac calls invalid is refused, and one it cannot take goes to the next', async () => {
	const { service, made } = links([async () => answer([ask('a')]), async () => answer([ask('a')])]);
	await service.openAsks();
	made[0].chat.mockRejectedValue(new RemoteFailure('method-denied'));
	expect(await service.send(message('a'))).toMatchObject({ status: 'sent' });
	made[0].chat.mockRejectedValue(new RemoteFailure('invalid-message'));
	expect(await service.send(message('a'))).toMatchObject({ status: 'refused' });
	expect(made[1].chat).toHaveBeenCalledTimes(1);
});
