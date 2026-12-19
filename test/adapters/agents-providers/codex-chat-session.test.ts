import { expect, test, vi } from 'vitest';
import { CodexChatSessionAdapter } from '../../../src/adapters/agents-providers/CodexChatSessionAdapter';
import {
	fixture,
	finish,
	id,
	lines,
	thread,
	answer,
	complete
} from './structured-chat-session/fixture';

test('MOCK Codex streams JSONL items, waits for exit and resumes only its own thread', async () => {
	const { factory, row, first, second, spawn } = fixture('codex');
	const session = factory.create(row);
	expect(session).toBeInstanceOf(CodexChatSessionAdapter);
	const delta = vi.fn();
	session.onDelta(delta);
	const turn = session.sendTurn('hello\n--help');
	const item = { type: 'command_execution', command: 'private' };
	first.stdout.write(lines(thread, { type: 'turn.started' }, { type: 'item.started', item }));
	expect(session.status).toBe('tool');
	first.stdout.write(lines({ type: 'item.completed', item }, answer));
	expect(delta.mock.calls.flat()).toEqual([
		{ type: 'tool', name: 'command_execution', active: true },
		{ type: 'tool', name: 'command_execution', active: false },
		{ type: 'text', text: 'ok' }
	]);
	finish(first, [complete]);
	await expect(turn).resolves.toBe('ok');
	expect(first.stdin.read().toString()).toBe('hello\n--help');
	expect(spawn.mock.calls[0][1]).toEqual([
		'exec',
		'--json',
		'--model',
		'gpt-6.2-sol',
		'-c',
		'model_reasoning_effort="medium"',
		'-'
	]);
	const next = session.sendTurn('more');
	expect(spawn.mock.calls[1][1]).toEqual([
		'exec',
		'resume',
		'--json',
		'--model',
		'gpt-6.2-sol',
		'-c',
		'model_reasoning_effort="medium"',
		id,
		'-'
	]);
	finish(second, [thread, answer, complete]);
	await expect(next).resolves.toBe('ok');
});
test.each([
	['401 Unauthorized', 'auth'],
	['usage limit reached', 'quota']
])('MOCK Codex classifies %s without forwarding diagnostics', async (message, status) => {
	const { factory, row, first } = fixture('codex');
	const turn = factory.create(row).sendTurn('hi');
	finish(first, [thread, { type: 'turn.failed', error: { message } }], 1);
	await expect(turn).rejects.toMatchObject({ code: 'provider', status });
});
