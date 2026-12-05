import { expect, test, vi } from 'vitest';
import { z } from 'zod';
import { structuredDesignCall } from '../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';

const mocked = vi.hoisted(() => ({ taskProcess: vi.fn() }));
vi.mock('../../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess', () => ({
	taskProcess: mocked.taskProcess,
	parsePositiveIntegerEnvironmentValue: (_v: string | undefined, fallback: number) => fallback
}));

test('structuredDesignCall preserves costUsd and budgetExhausted on error_max_budget_usd', async () => {
	mocked.taskProcess.mockResolvedValueOnce({
		code: 0,
		stop: undefined,
		stdout: [
			JSON.stringify({ type: 'system', subtype: 'init', model: 'claude-haiku-5-5' }),
			JSON.stringify({
				type: 'result',
				subtype: 'error_max_budget_usd',
				is_error: false,
				total_cost_usd: 0.72,
				modelUsage: { 'claude-haiku-5-5': {} }
			})
		].join('\n')
	});

	let caught: unknown;
	try {
		await structuredDesignCall('/tmp', {
			model: 'claude-haiku-5-5',
			effort: 'high',
			budget: 0.7,
			schema: z.object({ title: z.string() }),
			prompt: 'Draw',
			signal: new AbortController().signal
		});
	} catch (error) {
		caught = error;
	}
	expect(caught).toBeInstanceOf(Error);
	expect((caught as Error).message).toBe(
		'Claude did not produce a structured result (error_max_budget_usd).'
	);
	expect(caught).toMatchObject({ costUsd: 0.72, budgetExhausted: true });
});
