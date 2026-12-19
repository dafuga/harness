import { expect, test, vi } from 'vitest';
import { fixture, finish, id, thread, answer, complete } from './structured-chat-session/fixture';

test.each(['claude', 'codex'] as const)(
	'MOCK %s rejects overlap, late events and stopped turns',
	async (provider) => {
		const { factory, row, first } = fixture(provider);
		const session = factory.create(row);
		const turn = session.sendTurn('one');
		await expect(session.sendTurn('two')).rejects.toMatchObject({ code: 'busy' });
		session.stop();
		await expect(turn).rejects.toMatchObject({ code: 'stopped' });
		expect(first.kill).toHaveBeenCalledOnce();
		finish(first, [thread, answer, complete]);
		await expect(session.sendTurn('three')).rejects.toMatchObject({ code: 'stopped' });
	}
);
test.each([
	[[thread, answer], 0, 'protocol'],
	[[thread, answer, complete], 3, 'exit'],
	[[{ ...thread, thread_id: 'wrong' }, answer, complete], 0, 'protocol'],
	[[thread, answer, complete, answer], 0, 'protocol']
] as const)(
	'MOCK rejects incomplete, misrouted or failed streams %#',
	async (events, code, error) => {
		const { factory, row, first } = fixture('codex', id);
		const turn = factory.create(row).sendTurn('hello');
		finish(first, [...events], code);
		await expect(turn).rejects.toMatchObject({ code: error });
	}
);
test('MOCK timeout cancels preflight without launching late', async () => {
	vi.useFakeTimers();
	try {
		const { factory, row, auth, spawn } = fixture('claude');
		const gate = Promise.withResolvers<undefined>();
		auth.mockReturnValue(gate.promise);
		const turn = factory.create(row).sendTurn('hi');
		vi.advanceTimersByTime(2000);
		await expect(turn).rejects.toMatchObject({ code: 'timeout' });
		gate.resolve(undefined);
		await Promise.resolve();
		expect(spawn).not.toHaveBeenCalled();
	} finally {
		vi.useRealTimers();
	}
});
test('MOCK malformed output fails closed without leaking diagnostics', async () => {
	const { factory, row, first } = fixture('codex');
	const turn = factory.create(row).sendTurn('hi');
	first.stdout.write('private diagnostic\n');
	await expect(turn).rejects.toMatchObject({
		code: 'protocol',
		message: expect.not.stringContaining('private')
	});
	expect(first.kill).toHaveBeenCalledOnce();
});

test('MOCK a new hold prevents an already admitted session resuming', async () => {
	const { factory, row, first, hold, spawn } = fixture('codex');
	const session = factory.create(row);
	const turn = session.sendTurn('first');
	finish(first, [thread, answer, complete]);
	await expect(turn).resolves.toBe('ok');
	hold.mockReturnValue('exhausted');
	await expect(session.sendTurn('next')).rejects.toMatchObject({ code: 'process' });
	expect(spawn).toHaveBeenCalledOnce();
	expect(session.conversationId).toBe(id);
});
test('MOCK classifies stderr on failed exit without passing raw text to callers', async () => {
	const { factory, row, first } = fixture('codex');
	const turn = factory.create(row).sendTurn('hello');
	first.stderr.write('401 Unauthorized private diagnostic');
	finish(first, [], 1);
	await expect(turn).rejects.toMatchObject({
		code: 'provider',
		status: 'auth',
		exitCode: 1,
		message: expect.not.stringContaining('private')
	});
});
