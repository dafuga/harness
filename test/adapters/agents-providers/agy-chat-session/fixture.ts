import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { vi } from 'vitest';
import {
	AgyChatSessionAdapter,
	type AgyChatSessionAdapterConfig,
	type ModelChatSessionAdapter
} from '../../../../src/adapters/agents-providers/AgyChatSessionAdapter';

// Synthetic fixtures for https://antigravity.google/docs/cli/headless/; never run agy here.
export const id = '590d75dd-8fd7-4677-a232-1aa8f4154091';
export const init = { event: 'init', conversation_id: id, init: { model: 'gemini-4-neon-medium' } };
export const argv = [
	'--dangerously-skip-permissions',
	'--model',
	'gemini-4-neon-medium',
	'--settings',
	'{"useG1Credits":false,"modelProvider":""}',
	'--input-format',
	'stream-json',
	'--output-format',
	'stream-json'
];

export function update(step_type: string, state: string, data: object = {}) {
	return {
		event: 'step_update',
		step_update: { conversation_id: id, step_index: 2, step_type, state, ...data }
	};
}

export function result(response: string, data: object = {}) {
	return { event: 'result', result: { conversation_id: id, status: 'SUCCESS', response, ...data } };
}

export function lines(...events: unknown[]) {
	return events.map((event) => JSON.stringify(event) + '\n').join('');
}

function child() {
	return Object.assign(new EventEmitter(), {
		stdin: new PassThrough(),
		stdout: new PassThrough(),
		stderr: new PassThrough(),
		kill: vi.fn(() => true)
	});
}

export function fixture(conversationId?: string) {
	const first = child();
	const second = child();
	const spawn = vi
		.fn<AgyChatSessionAdapterConfig['spawn']>()
		.mockReturnValueOnce(first)
		.mockReturnValueOnce(second);
	const session: ModelChatSessionAdapter = new AgyChatSessionAdapter({
		model: 'gemini-4-neon',
		effort: 'medium',
		timeoutMs: 500,
		conversationId,
		spawn
	});
	return { first, second, spawn, session };
}
