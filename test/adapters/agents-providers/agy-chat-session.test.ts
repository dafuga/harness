import { spawn } from 'node:child_process';
import { afterEach, expect, test, vi } from 'vitest';
import { measureWorkload } from '../../support/measureWorkload';
import { argv, fixture, init, id, lines, result, update } from './agy-chat-session/fixture';

vi.mock('node:child_process', () => ({
	spawn: vi.fn(() => {
		throw Error('Unexpected live spawn');
	})
}));
afterEach(() => {
	vi.useRealTimers();
	expect(spawn).not.toHaveBeenCalled();
});

test('MOCK streams one conversation across turns and returns the authoritative response', () =>
	measureWorkload('adapter.agents-providers-agy-chat-session', 'two-turn-stream', async () => {
		const { session, first, spawn } = fixture();
		const delta = vi.fn();
		const unsubscribe = session.onDelta(delta);
		expect(session.status).toBe('idle');
		const turn = session.sendTurn('a\n"b"');
		expect(spawn).toHaveBeenCalledWith('agy', argv);
		expect(first.stdin.read().toString()).toBe(
			lines({ event: 'user', message: { content: 'a\n"b"' } })
		);
		await expect(session.sendTurn('overlap')).rejects.toMatchObject({ code: 'busy' });
		const chunk = Buffer.from(
			lines(
				init,
				update('user_input', 'DONE'),
				update('agent_response', 'ACTIVE', { text_delta: '🍎' })
			)
		);
		const split = chunk.indexOf('🍎') + 1;
		first.stdout.write(chunk.subarray(0, split));
		expect(session.conversationId).toBe(id);
		expect(delta).not.toHaveBeenCalled();
		first.stdout.write(chunk.subarray(split));
		expect(delta).toHaveBeenCalledWith({ type: 'text', text: '🍎' });
		first.stdout.write(lines(update('tool', 'ACTIVE', { tool_name: 'read_file' })));
		expect(session.status).toBe('tool');
		first.stdout.write(
			lines(
				update('tool', 'DONE', { tool_name: 'read_file' }),
				update('agent_response', 'DONE', { text_delta: '!' }),
				update('checkpoint', 'DONE')
			)
		);
		expect(session.status).toBe('responding');
		first.stdout.write(lines(result('Final answer')));
		await expect(turn).resolves.toBe('Final answer');
		expect(delta.mock.calls.flat()).toEqual([
			{ type: 'text', text: '🍎' },
			{ type: 'tool', name: 'read_file', active: true },
			{ type: 'tool', name: 'read_file', active: false },
			{ type: 'text', text: '!' }
		]);
		unsubscribe();
		const next = session.sendTurn('again');
		first.stdout.write(
			lines(update('agent_response', 'DONE', { text_delta: 'yes' }), result('yes'))
		);
		await expect(next).resolves.toBe('yes');
		expect(delta).toHaveBeenCalledTimes(4);
		expect(spawn).toHaveBeenCalledTimes(1);
		expect(session.status).toBe('idle');
		session.stop();
		expect(first.kill).toHaveBeenCalledTimes(1);
	}));

test('MOCK resumes after close without replaying the interrupted turn', async () => {
	const { session, first, second, spawn } = fixture();
	const pending = session.sendTurn('first');
	first.stdout.write(lines(init));
	first.emit('close', 17);
	await expect(pending).rejects.toMatchObject({ code: 'exit', exitCode: 17 });
	const resumed = session.sendTurn('next');
	expect(spawn).toHaveBeenLastCalledWith('agy', [...argv, '--conversation', id]);
	expect(second.stdin.read().toString()).toBe(
		lines({ event: 'user', message: { content: 'next' } })
	);
	first.stdout.write(lines(result('late')));
	first.emit('error', Error('late'));
	second.stdout.write(lines(init, result('resumed')));
	await expect(resumed).resolves.toBe('resumed');
	session.stop();
});

test('MOCK rejects provider errors even before init and does not echo raw stderr', async () => {
	const { session, first } = fixture();
	const pending = session.sendTurn('hello');
	first.stderr.write('unrelated diagnostics');
	first.stdout.write(
		lines(result('', { conversation_id: '', status: 'ERROR', error: 'no model' }))
	);
	await expect(pending).rejects.toMatchObject({
		code: 'provider',
		status: 'ERROR',
		message: 'no model'
	});
	expect(first.kill).toHaveBeenCalledTimes(1);
	expect(session.conversationId).toBeUndefined();
});

test.each([
	'bad json\n',
	lines(null),
	lines({ event: 'unexpected' }),
	lines(init),
	lines(update('agent_response', 'ACTIVE', { text_delta: 5 })),
	lines(update('tool', 'ACTIVE')),
	lines(update('other', 'DONE')),
	lines(update('user_input', 'unknown')),
	lines(result('bad', { conversation_id: 'other' })),
	lines(result('bad', { status: 'UNKNOWN' })),
	lines(result('bad', { response: null }))
])('MOCK rejects invalid stream frame %#', async (frame) => {
	const { session, first } = fixture();
	const turn = session.sendTurn('test');
	first.stdout.write(lines(init) + frame);
	await expect(turn).rejects.toMatchObject({ code: 'protocol' });
	expect(session.conversationId).toBe(id);
	expect(first.kill).toHaveBeenCalledTimes(1);
});

test('MOCK times out, resumes, and stops a pending turn exactly once', async () => {
	vi.useFakeTimers();
	const { session, first, second, spawn } = fixture(id);
	const pending = session.sendTurn('wait');
	expect(spawn).toHaveBeenCalledWith('agy', [...argv, '--conversation', id]);
	vi.advanceTimersByTime(500);
	await expect(pending).rejects.toMatchObject({ code: 'timeout' });
	expect(first.kill).toHaveBeenCalledTimes(1);
	const retry = session.sendTurn('retry');
	first.emit('close', 1);
	session.stop();
	session.stop();
	await expect(retry).rejects.toMatchObject({ code: 'stopped' });
	await expect(session.sendTurn('late')).rejects.toMatchObject({ code: 'stopped' });
	expect(second.kill).toHaveBeenCalledTimes(1);
	expect(session.status).toBe('stopped');
	expect(vi.getTimerCount()).toBe(0);
});

test('MOCK handles spawn and pipe failures without leaving a busy session', async () => {
	const { session, first, spawn } = fixture();
	spawn
		.mockReset()
		.mockImplementationOnce(() => {
			throw Error('unavailable');
		})
		.mockReturnValueOnce(first);
	await expect(session.sendTurn('one')).rejects.toMatchObject({ code: 'process' });
	const turn = session.sendTurn('two');
	first.stdin.emit('error', Error('broken pipe'));
	await expect(turn).rejects.toMatchObject({ code: 'process' });
	expect(session.status).toBe('idle');
});

test('MOCK drains the last response before close and resumes an idle session', async () => {
	const { first, second, session, spawn } = fixture();
	const pending = session.sendTurn('question');
	first.stdout.write(lines(init));
	first.emit('exit', 0);
	first.stdout.write(lines(result('answer')));
	first.emit('close', 0);
	await expect(pending).resolves.toBe('answer');
	const next = session.sendTurn('next');
	expect(spawn).toHaveBeenLastCalledWith('agy', [...argv, '--conversation', id]);
	second.stdout.write(lines({ ...init, conversation_id: 'wrong' }));
	await expect(next).rejects.toMatchObject({ code: 'protocol' });
	expect(session.conversationId).toBe(id);
	expect(second.kill).toHaveBeenCalledTimes(1);
});

test('MOCK rejects a result before init and a throwing subscriber without hanging', async () => {
	const { first, second, session } = fixture();
	const early = session.sendTurn('one');
	first.stdout.write(lines(result('unsolicited')));
	await expect(early).rejects.toMatchObject({ code: 'protocol' });
	session.onDelta(() => {
		throw Error('subscriber failed');
	});
	const next = session.sendTurn('two');
	second.stdout.write(
		lines(init, update('agent_response', 'DONE', { text_delta: 'ok' }), result('ok'))
	);
	await expect(next).rejects.toMatchObject({ code: 'observer' });
	expect(second.kill).toHaveBeenCalledTimes(1);
	expect(session.status).toBe('idle');
});

test('MOCK rejects invalid process configuration before launch', () => {
	expect(() => fixture('--untrusted')).toThrow();
});
