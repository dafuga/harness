import { expect, test, vi } from 'vitest';
import { ClaudeChatSessionAdapter } from '../../../src/adapters/agents-providers/ClaudeChatSessionAdapter';
import { fixture, finish, id, lines, init, result } from './structured-chat-session/fixture';

test('MOCK Claude streams fragmented lines without duplicating assistant snapshots, then resumes', async () => {
	const { factory, row, first, second, spawn } = fixture('claude');
	const session = factory.create(row);
	expect(session).toBeInstanceOf(ClaudeChatSessionAdapter);
	const delta = vi.fn();
	session.onDelta(delta);
	const turn = session.sendTurn('hello\nworld');
	await Promise.resolve();
	const events = claudeEvents();
	first.stdout.write(events.slice(0, 9));
	first.stdout.write(events.slice(9));
	expect(delta.mock.calls.flat()).toEqual([
		{ type: 'text', text: 'o' },
		{ type: 'text', text: 'k' },
		{ type: 'tool', name: 'Read', active: true },
		{ type: 'tool', name: 'Read', active: false }
	]);
	finish(first, [
		{ type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }] } },
		result
	]);
	await expect(turn).resolves.toBe('ok');
	expect(delta).toHaveBeenCalledTimes(4);
	expect(JSON.parse(first.stdin.read().toString())).toMatchObject({
		type: 'user',
		message: { role: 'user', content: 'hello\nworld' }
	});
	const [, args, env] = spawn.mock.calls[0];
	expect(args).toEqual([
		'--print',
		'--verbose',
		'--input-format',
		'stream-json',
		'--output-format',
		'stream-json',
		'--include-partial-messages',
		'--model',
		'claude-opus-5-5',
		'--effort',
		'medium',
		'--session-id',
		id
	]);
	expect(env).toEqual({
		CLAUDE_CODE_RESUME_TOKEN_THRESHOLD: '1000000000',
		CLAUDE_CODE_RESUME_THRESHOLD_MINUTES: '1000000000'
	});
	const next = session.sendTurn('more');
	await Promise.resolve();
	expect(spawn.mock.calls[1][1].slice(-2)).toEqual(['--resume', id]);
	finish(second, [init, result]);
	await expect(next).resolves.toBe('ok');
});
test('MOCK Claude refuses failed auth before launch', async () => {
	const { factory, row, auth, spawn } = fixture('claude');
	auth.mockResolvedValue('claude-sign-in');
	await expect(factory.create(row).sendTurn('hi')).rejects.toMatchObject({
		code: 'provider',
		status: 'claude-sign-in'
	});
	expect(spawn).not.toHaveBeenCalled();
});
test('MOCK Claude quota result never becomes a reply', async () => {
	const { factory, row, first } = fixture('claude');
	const turn = factory.create(row).sendTurn('hi');
	await Promise.resolve();
	finish(first, [init, { ...result, is_error: true, result: 'Rate limit exceeded' }]);
	await expect(turn).rejects.toMatchObject({ code: 'provider', status: 'quota' });
});

function claudeEvents() {
	const frame = (event: object) => ({ type: 'stream_event', session_id: id, event });
	return lines(
		init,
		frame({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'o' } }),
		frame({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'k' } }),
		frame({
			type: 'content_block_start',
			index: 1,
			content_block: { type: 'tool_use', name: 'Read' }
		}),
		frame({ type: 'content_block_stop', index: 1 })
	);
}
