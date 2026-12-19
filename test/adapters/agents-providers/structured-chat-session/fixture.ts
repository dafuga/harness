import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { vi } from 'vitest';
import { TrackerChatProviderAdapter } from '../../../../src/adapters/agents-providers/TrackerChatProviderAdapter';
import type { TrackerChatSession } from '../../../../src/adapters/agents-providers/TrackerChatProviderAdapter.types';
import { id, lines } from '../agy-chat-session/fixture';

export { id, lines };
export function child() {
	return Object.assign(new EventEmitter(), {
		stdin: new PassThrough(),
		stdout: new PassThrough(),
		stderr: new PassThrough(),
		kill: vi.fn(() => true)
	});
}
export function fixture(
	provider: TrackerChatSession['provider'],
	conversation_id: string | null = null
) {
	const row: TrackerChatSession = {
		id,
		provider,
		role: 'chat',
		model: { claude: 'opus', codex: 'sol', agy: 'gemini-4-neon' }[provider],
		effort: 'medium',
		conversation_id,
		node: 'mock',
		project: null,
		item_id: 'fixture',
		state: 'active',
		created_at: 0,
		updated_at: 0
	};
	const first = child(),
		second = child();
	const spawn = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
	const authorize = vi.fn(() => true);
	const hold = vi.fn<() => string | null>(() => null);
	const auth = vi.fn<() => Promise<'claude-sign-in' | undefined>>(async () => undefined);
	const factory = new TrackerChatProviderAdapter({
		timeoutMs: 2000,
		spawn,
		authorize,
		providerHold: hold,
		claudeAuthProblem: auth
	});
	return { row, first, second, spawn, authorize, hold, auth, factory };
}
export function finish(proc: ReturnType<typeof child>, events: unknown[], code = 0) {
	proc.stdout.end(lines(...events).trimEnd());
	proc.stderr.end();
	proc.emit('close', code);
}
export const thread = { type: 'thread.started', thread_id: id };
export const answer = { type: 'item.completed', item: { type: 'agent_message', text: 'ok' } };
export const complete = { type: 'turn.completed' };
export const init = { type: 'system', subtype: 'init', session_id: id };
export const result = {
	type: 'result',
	subtype: 'success',
	session_id: id,
	is_error: false,
	result: 'ok'
};
