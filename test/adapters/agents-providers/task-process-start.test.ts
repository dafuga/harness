import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { taskProcess } from '../../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess';
import { ExpectedCliError } from '../../../src/core/errors';
import type { Admit, LaunchEvent, LaunchInput } from './task-process-start.test.types';

const start = taskProcess as unknown as (
	command: string[],
	input: LaunchInput,
	admit: Admit
) => Promise<unknown>;
const notice = 'Waiting for CPU and memory reservations';
const timedOut = 'Resource queue wait timed out: ' + notice;

function launchInput(events: LaunchEvent[], signal = new AbortController().signal): LaunchInput {
	return {
		...{ provider: 'codex', model: 'gpt-6-luna', intelligence: 'medium' },
		...{ cwd: process.cwd(), prompt: 'Say nothing.', signal },
		onLaunch: (event) => events.push(event)
	};
}

/** The queue as it stood in the stalled build: it states why it waits and admits nothing. */
const neverAdmits =
	(waits: number[]): Admit =>
	(_request, _action, _env, options) =>
		new Promise((_resolve, reject) => {
			waits.push(options.waitTimeoutMs ?? -1);
			options.onWaiting?.(notice);
			const timer = setTimeout(
				() => reject(new ExpectedCliError(timedOut)),
				options.waitTimeoutMs ?? 60_000
			);
			options.signal?.addEventListener('abort', () => {
				clearTimeout(timer);
				reject(options.signal!.reason);
			});
		});

beforeEach(() => {
	vi.stubEnv('HARNESS_TASK_START_WAIT_MS', '40');
	vi.stubEnv('HARNESS_TASK_START_BACKOFF_MS', '10');
});
afterEach(() => vi.unstubAllEnvs());

describe('task process start', () => {
	it('relaunches a worker the queue never admits twice, then fails as never started', async () => {
		const waits: number[] = [];
		const events: LaunchEvent[] = [];
		await expect(start(['true'], launchInput(events), neverAdmits(waits))).rejects.toThrow(
			/^Worker never started: 3 launches waited \d+ s for admission \(Resource queue wait timed out: Waiting for CPU and memory reservations\)$/
		);
		expect(waits).toEqual([40, 40, 40]);
		expect(events[0]).toMatchObject({ state: 'waiting', launch: 1, waitedMs: 0 });
		const stalled = events.filter((event) => event.state === 'stalled');
		expect(stalled.map((event) => event.launch)).toEqual([1, 2, 3]);
		expect(stalled.at(-1)).toMatchObject({ reason: timedOut });
		expect(stalled.at(-1)!.waitedMs).toBeGreaterThanOrEqual(120);
		expect(events.some((event) => event.state === 'started')).toBe(false);
	});

	it('keeps the interruption of a turn that is stopped while it waits', async () => {
		const stop = new AbortController();
		const events: LaunchEvent[] = [];
		const running = start(['true'], launchInput(events, stop.signal), neverAdmits([]));
		await delay(15);
		stop.abort(new DOMException('stopped at the 17 min part limit', 'TimeoutError'));
		await expect(running).rejects.toThrow('stopped at the 17 min part limit');
		expect(events.some((event) => event.state === 'stalled')).toBe(false);
	});

	it('says how long a worker waited once the queue admits it', async () => {
		const events: LaunchEvent[] = [];
		const late: Admit = async (_request, action, _env, options) => {
			options.onWaiting?.(notice);
			await delay(30);
			return action({ env: {}, track: () => {} });
		};
		await start(['true'], launchInput(events), late).catch(() => undefined);
		expect(events.map((event) => event.state)).toEqual(['waiting', 'waiting', 'started']);
		expect(events[1]).toMatchObject({ launch: 1, reason: notice });
		expect(events[2].waitedMs).toBeGreaterThanOrEqual(25);
	});
});
