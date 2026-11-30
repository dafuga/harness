import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ModuleTaskRunnerAdapter } from '../../../src/adapters/agents-providers/ModuleTaskRunnerAdapter';
import { taskSelection } from '../../../src/services/agents-providers/module-task-service/taskPrompt';

const sampleConversationId = '671d8a6d-4d8f-43fa-bdf0-b8ec67bd7dc8';

function sampleGeminiStdout(): string {
	return [
		JSON.stringify({
			event: 'init',
			conversation_id: sampleConversationId,
			init: { model: 'gemini-4-hydrogen-medium' }
		}),
		JSON.stringify({
			event: 'result',
			result: {
				conversation_id: sampleConversationId,
				status: 'SUCCESS',
				response: 'Done.',
				usage: {
					input_tokens: 1200,
					output_tokens: 80,
					thinking_tokens: 20,
					cache_read_tokens: 400
				}
			}
		})
	].join('\n');
}

describe('ModuleTaskRunnerAdapter gemini provider', () => {
	it('maps gemini-* models to gemini provider and builds agy command', () => {
		const selected = taskSelection({ model: 'gemini-4-hydrogen', intelligence: 'medium' });
		expect(selected).toEqual({
			provider: 'gemini',
			model: 'gemini-4-hydrogen',
			intelligence: 'medium'
		});
		const cmd = new ModuleTaskRunnerAdapter().command({
			...selected,
			session: { resume: sampleConversationId }
		});
		expect(cmd).toEqual(
			expect.arrayContaining([
				'--model',
				'gemini-4-hydrogen-medium',
				'--output-format',
				'stream-json',
				'--resume',
				sampleConversationId
			])
		);
	});

	it('parses agy stream-json init, result, usage, and session id', async () => {
		const cwd = await mkdtemp(join(tmpdir(), 'harness-gemini-runner-'));
		try {
			const runner = new ModuleTaskRunnerAdapter(async () => ({
				code: 0,
				stdout: sampleGeminiStdout()
			}));
			const result = await runner.run({
				provider: 'gemini',
				model: 'gemini-4-hydrogen',
				intelligence: 'medium',
				cwd,
				prompt: 'Implement unit',
				signal: new AbortController().signal,
				session: {}
			});
			expect(result.reportedModel).toBe('gemini-4-hydrogen-medium');
			expect(result.text).toBe('Done.');
			expect(result.sessions?.[0]?.sessionId).toBe(sampleConversationId);
			expect(result.usage?.inputTokens).toBe(1200);
			expect(result.usage?.outputTokens).toBe(80);
			expect(result.usage?.cacheReadTokens).toBe(400);
			expect(result.usage?.reasoningTokens).toBe(20);
		} finally {
			await rm(cwd, { recursive: true, force: true });
		}
	});
});
