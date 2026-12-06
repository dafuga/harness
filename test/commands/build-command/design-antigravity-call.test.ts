import { readdir } from 'node:fs/promises';
import { afterEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { structuredDesignCall } from '../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { withTempDir } from '../../support/temporary';

const mocked = vi.hoisted(() => ({ taskProcess: vi.fn() }));
vi.mock('../../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess', () => ({
	taskProcess: mocked.taskProcess,
	parsePositiveIntegerEnvironmentValue: (_v: string | undefined, fallback: number) => fallback
}));

afterEach(() => {
	mocked.taskProcess.mockReset();
});

const agyRequest = (images?: Buffer[]) => ({
	cli: 'gemini' as const,
	model: 'antigravity-claude-sonnet-5-5',
	effort: 'high',
	budget: 2,
	schema: z.object({ title: z.string(), html: z.string() }),
	prompt: 'Draw desktop',
	images,
	signal: new AbortController().signal
});

test('structuredDesignCall invokes agy for antigravity-claude-sonnet-5-5 and parses stream-json result', () =>
	withTempDir('design-agy-call-', async (root) => {
		mocked.taskProcess.mockResolvedValueOnce({
			code: 0,
			stop: undefined,
			stdout: [
				JSON.stringify({
					event: 'init',
					conversation_id: '11111111-1111-4111-8111-111111111111',
					init: { model: 'claude-sonnet-5-5-high' }
				}),
				JSON.stringify({
					event: 'result',
					result: {
						conversation_id: '11111111-1111-4111-8111-111111111111',
						status: 'SUCCESS',
						structured_output: { title: 'Hub page', html: '<html></html>' },
						usage: { input_tokens: 100, output_tokens: 40 }
					}
				})
			].join('\n')
		});

		const result = await structuredDesignCall(
			root,
			agyRequest([Buffer.from([0x89, 0x50, 0x4e, 0x47])])
		);

		expect(mocked.taskProcess).toHaveBeenCalledTimes(1);
		const [command, input] = mocked.taskProcess.mock.calls[0];
		expect(command).toEqual(
			expect.arrayContaining(['--model', 'claude-sonnet-5-5-high', '--json-schema'])
		);
		expect(command).not.toContain('--input-format');
		expect(input.provider).toBe('gemini');
		expect(input.prompt).toContain('view_file');
		expect(result).toMatchObject({
			model: 'claude-sonnet-5-5-high',
			costUsd: 0,
			data: { title: 'Hub page', html: '<html></html>' }
		});
		expect(await readdir(root)).toEqual([]);
	}));

test('structuredDesignCall rejects mismatched Antigravity model', () =>
	withTempDir('design-agy-model-err-', async (root) => {
		mocked.taskProcess.mockResolvedValueOnce({
			code: 0,
			stop: undefined,
			stdout: [
				JSON.stringify({
					event: 'init',
					conversation_id: '11111111-1111-4111-8111-111111111111',
					init: { model: 'gemini-4-hydrogen-medium' }
				}),
				JSON.stringify({
					event: 'result',
					result: {
						conversation_id: '11111111-1111-4111-8111-111111111111',
						status: 'SUCCESS',
						structured_output: { title: 'Hub page', html: '<html></html>' }
					}
				})
			].join('\n')
		});
		await expect(structuredDesignCall(root, agyRequest())).rejects.toThrow(
			'Antigravity ran a different model.'
		);
	}));

test('structuredDesignCall classifies Antigravity quota errors', () =>
	withTempDir('design-agy-quota-err-', async (root) => {
		mocked.taskProcess.mockResolvedValueOnce({
			code: 1,
			stop: undefined,
			stdout: JSON.stringify({
				event: 'result',
				result: {
					conversation_id: '11111111-1111-4111-8111-111111111111',
					status: 'ERROR',
					error: 'resource_exhausted quota'
				}
			})
		});
		await expect(structuredDesignCall(root, agyRequest())).rejects.toThrow(/provider limit/);
	}));
