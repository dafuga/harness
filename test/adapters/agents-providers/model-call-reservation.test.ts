import { beforeEach, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { structuredDesignCall } from '../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { taskProcess } from '../../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess';

const queue = vi.hoisted(() => ({ work: vi.fn() }));
vi.mock('../../../src/utils/execution-runtimes/resourceWork', () => ({
	resourceWork: queue.work
}));

/** The queue is asked and admits nothing: what was asked of it is all that is read. */
const refused = new Error('not admitted');
const signal = new AbortController().signal;
const worker = { provider: 'claude', model: 'claude-haiku-5-5', intelligence: 'max' } as const;
const question = {
	...{ model: 'claude-haiku-5-5', effort: 'max', budget: 0.5, prompt: 'Judge the pair.' },
	schema: z.object({ verdict: z.string() })
};
const asked = () => queue.work.mock.calls.at(-1)!;

beforeEach(() => {
	queue.work.mockReset();
	queue.work.mockRejectedValue(refused);
	for (const name of ['HARNESS_TASK_CPUS', 'HARNESS_TASK_MEMORY_MIB', 'HARNESS_BUILD_MOCK'])
		vi.stubEnv(name, undefined);
});

describe('what a model call reserves on this computer', () => {
	test('a worker, which runs tools here, reserves a core and 2 GiB as coding work', async () => {
		const input = { ...worker, cwd: '/repo', prompt: 'Build the part.', signal };
		await expect(taskProcess(['claude', '-p'], input)).rejects.toBe(refused);
		expect(asked()[0]).toEqual({
			...{ priority: 'coding', label: 'Module task CLI' },
			...{ cpus: 1, memoryMiB: 2048 }
		});
	});

	test('a model-only call, which runs no tool here, reserves what it uses', async () => {
		// Measured on dcnuc3, 7 Dec: `claude -p --tools ''` at 1.1-2.6% of a core and 181-256 MB,
		// while 9-11 such calls waited behind 5 that each held a core and 2 GiB.
		await expect(structuredDesignCall('/repo', question)).rejects.toBe(refused);
		expect(asked()[0]).toEqual({
			...{ priority: 'coding', label: 'Module task CLI' },
			...{ cpus: 0.25, memoryMiB: 512 }
		});
	});

	test('a call that asks to wait ahead of coding work is queued so, for no longer than it says', async () => {
		const review = { ...question, priority: 'agent-test' as const, waitTimeoutMs: 100_000 };
		await expect(structuredDesignCall('/repo', review)).rejects.toBe(refused);
		expect(asked()[0]).toMatchObject({ priority: 'agent-test', cpus: 0.25, memoryMiB: 512 });
		expect(asked()[3]).toMatchObject({ waitTimeoutMs: 100_000 });
	});

	test('the environment still sets the reservation of either kind', async () => {
		vi.stubEnv('HARNESS_TASK_CPUS', '2');
		vi.stubEnv('HARNESS_TASK_MEMORY_MIB', '4096');
		await expect(structuredDesignCall('/repo', question)).rejects.toBe(refused);
		expect(asked()[0]).toMatchObject({ cpus: 2, memoryMiB: 4096 });
	});
});
