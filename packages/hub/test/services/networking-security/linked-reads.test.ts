import { expect, test } from 'vitest';
import { RemoteFailure } from '../../../../remote/src/index';
import { at, ask, answer, message, links, failure } from '../../support/linkedComputers';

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

test('overlapping open-question refreshes share a failed read and recover cleanly on the next refresh', async () => {
	let entered!: () => void;
	const firstStarted = new Promise<void>((resolve) => {
		entered = resolve;
	});
	let failFirst!: (error: Error) => void;
	const firstRead = new Promise<unknown>((_, reject) => {
		failFirst = reject;
	});
	let attempt = 0;
	const { service, made, create, get } = links([
		() => {
			attempt += 1;
			if (attempt === 1) {
				entered();
				return firstRead;
			}
			return Promise.resolve(answer([ask('recovered')]));
		}
	]);

	const first = service.openAsks();
	await firstStarted;
	const second = service.openAsks();

	expect(get).toHaveBeenCalledTimes(1);
	expect(create).toHaveBeenCalledTimes(1);
	expect(made[0].request).toHaveBeenCalledTimes(1);

	failFirst(new RemoteFailure('offline'));
	const [firstResult, secondResult] = await Promise.all([first, second]);
	expect(firstResult).toEqual({ state: 'no-answer' });
	expect(secondResult).toEqual(firstResult);
	expect(get).toHaveBeenCalledTimes(1);
	expect(made[0].request).toHaveBeenCalledTimes(1);
	expect(made[0].close).toHaveBeenCalledTimes(1);

	const next = await service.openAsks();
	expect(next).toEqual({
		state: 'ready',
		linked: 1,
		answered: 1,
		value: { asks: [ask('recovered')], total: 1, unreadable: 0, readAt: at }
	});
	expect(get).toHaveBeenCalledTimes(2);
	expect(create).toHaveBeenCalledTimes(2);
	expect(made[0].request).toHaveBeenCalledTimes(2);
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
