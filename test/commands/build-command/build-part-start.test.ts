import { afterEach, describe, expect, test, vi } from 'vitest';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { waveNote } from '../../../src/commands/development-tooling/build-command/buildTaskWaves';
import { ModuleTaskWorkerService } from '../../../src/services/agents-providers/ModuleTaskWorkerService';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';
import type { LaunchEvent, Turn } from './build-part-start.test.types';

const minutes = (count: number) => count * 60_000;
const interrupted = { error: 'Task CLI interrupted.', executions: [] };
const neverStarted =
	'Worker never started: 3 launches waited 360 s for admission (Resource queue wait timed out: Waiting for CPU and memory reservations)';

/** The live port's worker turns, held open; each reports its launch the way the task runner does. */
function heldTurns() {
	const turns: Turn[] = [];
	const once = vi.spyOn(ModuleTaskWorkerService.prototype, 'once').mockImplementation(
		(...args: unknown[]) =>
			new Promise((resolve) => {
				const signal = args[2] as AbortSignal;
				const hooks = args[3] as { onLaunch?: (event: LaunchEvent) => void } | undefined;
				const end = (result: object) =>
					resolve({ status: 'failed', task: 'stub', result } as never);
				signal.addEventListener('abort', () => end(interrupted));
				turns.push({ signal, launch: (event) => hooks?.onLaunch?.(event), end });
			})
	);
	return { turns, once };
}

async function buildWithLivePort() {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
	const held = heldTurns();
	const fake = fakePorts();
	fake.ports.work = taskBuildPorts('.', 'zv81my49pj').work;
	const building = runTaskBuild(receiptFixture(), buildPlanFixture(), fake.ports, async () => {});
	await vi.waitFor(() => expect(held.turns).toHaveLength(2));
	return { ...held, building };
}

afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe('bottom-up task build worker start', () => {
	test('the part limit counts work, not the wait for a start, and the row says the wait', async () => {
		const { turns, building } = await buildWithLivePort();
		for (const turn of turns) turn.launch({ state: 'waiting', launch: 1, waitedMs: 0 });
		await vi.advanceTimersByTimeAsync(minutes(16));
		for (const turn of turns) turn.launch({ state: 'started', launch: 1, waitedMs: minutes(16) });
		await vi.advanceTimersByTimeAsync(minutes(2));
		expect(turns.map((turn) => turn.signal.aborted)).toEqual([false, false]);
		await vi.advanceTimersByTimeAsync(minutes(15));
		expect(turns.map((turn) => turn.signal.aborted)).toEqual([true, true]);
		const result = await building;
		expect(result.taskBuild!.parts[0].stages.at(-1)).toMatchObject({
			...{ stage: 'code', result: 'fail', cause: 'code' },
			detail: 'worker failed: stopped at the 17 min part limit; waited 16.0 min for a start'
		});
	});

	test('a worker that was never started fails with that cause, in its row and wave note', async () => {
		const { turns, building } = await buildWithLivePort();
		for (const turn of turns) turn.launch({ state: 'waiting', launch: 1, waitedMs: 0 });
		await vi.advanceTimersByTimeAsync(minutes(6));
		for (const turn of turns) turn.end({ error: neverStarted, executions: [] });
		const part = (await building).taskBuild!.parts[0];
		expect(turns.map((turn) => turn.signal.aborted)).toEqual([false, false]);
		expect(part.stages.at(-1)).toMatchObject({
			...{ stage: 'code', result: 'fail', cause: 'start' },
			detail: `worker failed: ${neverStarted}; waited 6.0 min for a start`
		});
		const note = waveNote({
			...{ item: 'zv81my49pj', label: 'wave 1 of 1', limit: 2, minutes: 6 },
			parts: [{ part, rows: part.stages }]
		});
		expect(note).toContain('| code fail (start) |');
		expect(note).toMatch(/\| waited 6\.0 min for a start$/);
	});
});
