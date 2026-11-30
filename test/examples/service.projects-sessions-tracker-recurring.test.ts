import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerRecurringService } from '../../src/services/projects-sessions/TrackerRecurringService';

const at = Date.parse('2026-06-01T10:00:00Z');
const iso = '2026-06-01T10:00:00.000Z';
const wake = {
	kind: 'recurring_due',
	key: `recurring_due|it1|${iso}`,
	itemId: 'it1',
	at,
	payload: { occurrence: iso, every_tz: 'UTC' }
};
const job = { item_id: 'it1', wake_on: 'finding', timeout_s: 60, updated_at: 1 };
const queuedWork = (o: object = {}) => ({ phase: 'queued', wake, job: { ...job, ...o } });
const tick = 'TrackerRecurringService.tick';

function record(symbol: string, state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	const file = `${state}.json`;
	const unitId = 'service.projects-sessions-tracker-recurring';
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file }, cases);
}

function stub<T>(value: T) {
	return vi.fn((..._args: unknown[]): T => value);
}

function fixture(jobs?: unknown) {
	const repository = {
		jobStatus: stub({ jobs: 0, running: [], queued: 0 }),
		activeItemIds: stub<string[]>([]),
		advance: stub<unknown>(undefined),
		work: stub<unknown[]>([]),
		settle: stub(true),
		claim: stub(true),
		boxJobs: { read: stub<{ cmd: string } | undefined>({ cmd: 'echo hi' }) }
	};
	const enqueue = vi.fn();
	const options: Record<string, unknown> = { now: () => at, enqueue, jobs };
	return { repository, enqueue, options, signal: new AbortController().signal };
}

function runner(receipt: unknown, busy = false) {
	return {
		busy: vi.fn(() => busy),
		start: vi.fn(async () => receipt),
		observe: vi.fn(),
		drain: vi.fn(async () => {})
	};
}

function serviceOf(f: ReturnType<typeof fixture>) {
	return new TrackerRecurringService(f.repository as never, f.options as never);
}

test('status reports whether jobs are enabled and drain runs the runner', async () => {
	const bare = fixture();
	expect(serviceOf(bare).status()).toEqual({ enabled: false, jobs: 0, running: [], queued: 0 });
	await expect(serviceOf(bare).drain()).resolves.toBeUndefined();
	const jobs = runner(undefined);
	const withJobs = fixture(jobs);
	expect(serviceOf(withJobs).status().enabled).toBe(true);
	await serviceOf(withJobs).drain();
	expect(jobs.drain).toHaveBeenCalledTimes(1);
	record('TrackerRecurringService.status', 'status-and-drain', [
		{ name: 'no runner reports disabled', input: {}, output: { enabled: false } },
		{ name: 'drain without runner resolves', input: {}, output: null },
		{ name: 'runner reports enabled and drains', input: {}, output: { enabled: true } }
	]);
});

test('tick asks the repository to advance each active recurring item', async () => {
	const f = fixture();
	f.repository.activeItemIds.mockReturnValue(['a', 'b']);
	await serviceOf(f).tick(f.signal);
	expect(f.repository.advance).toHaveBeenCalledTimes(2);
	expect(f.repository.advance).toHaveBeenNthCalledWith(1, 'a', at, expect.any(Function));
	expect(f.repository.advance).toHaveBeenNthCalledWith(2, 'b', at, expect.any(Function));
	const aborted = fixture();
	const controller = new AbortController();
	controller.abort();
	aborted.repository.activeItemIds.mockReturnValue(['a']);
	await serviceOf(aborted).tick(controller.signal);
	expect(aborted.repository.advance).not.toHaveBeenCalled();
	expect(aborted.repository.work).not.toHaveBeenCalled();
	record(tick, 'tick-advances-every-active-item', [
		{
			name: 'advances each active item in order',
			input: { items: ['a', 'b'] },
			output: { advanced: 2 }
		},
		{ name: 'aborted tick does nothing', input: { aborted: true }, output: { advanced: 0 } }
	]);
});

test('wake work is enqueued then settled', async () => {
	const f = fixture();
	const work = { phase: 'wake', wake };
	f.repository.work.mockReturnValue([work]);
	await serviceOf(f).tick(f.signal);
	expect(f.enqueue).toHaveBeenCalledTimes(1);
	expect(f.enqueue).toHaveBeenCalledWith(wake);
	expect(f.repository.settle).toHaveBeenCalledTimes(1);
	expect(f.repository.settle).toHaveBeenCalledWith(work);
	record('TrackerRecurringService.tick', 'wake-work-is-enqueued-then-settled', [
		{ name: 'wake enqueued then settled', input: { phase: 'wake' }, output: { enqueued: 1 } }
	]);
});

test('errors are collected and rethrown', async () => {
	const f = fixture();
	const outbox = new Error('outbox');
	f.repository.work.mockReturnValue([{ phase: 'wake', wake }]);
	f.enqueue.mockImplementation(() => {
		throw outbox;
	});
	const service = serviceOf(f);
	await expect(service.tick(f.signal)).rejects.toBe(outbox);
	f.repository.activeItemIds.mockReturnValue(['a']);
	f.repository.advance.mockImplementation(() => {
		throw new Error('advance');
	});
	const error = await service.tick(f.signal).catch((caught: unknown) => caught);
	expect(error).toBeInstanceOf(AggregateError);
	const aggregate = error as AggregateError;
	expect(aggregate.message).toBe('Tracker recurring work failed');
	expect(aggregate.errors.map((item: Error) => item.message)).toEqual(['advance', 'outbox']);
	expect(f.repository.advance).toHaveBeenCalledTimes(1);
	record('TrackerRecurringService.tick', 'errors-are-collected-and-rethrown', [
		{ name: 'one error rethrown as is', input: { errors: ['outbox'] }, error: 'outbox' },
		{
			name: 'several errors aggregated',
			input: { errors: ['advance', 'outbox'] },
			error: 'Tracker recurring work failed'
		}
	]);
});

test('finding job settles and wakes', async () => {
	const jobs = runner({ code: 10, timedOut: false, output: 'found 3 issues\n' });
	const f = fixture(jobs);
	const work = queuedWork();
	f.repository.work.mockReturnValue([work]);
	await serviceOf(f).tick(f.signal);
	expect(f.repository.claim).toHaveBeenCalledWith(work);
	expect(jobs.start).toHaveBeenCalledWith(
		{ ...job, cmd: 'echo hi', key: wake.key, occurrence: iso },
		f.signal
	);
	const [first, second] = f.repository.settle.mock.calls;
	expect(first[0]).toEqual({ ...work, phase: 'claimed' });
	expect(first[1]).toEqual(
		expect.objectContaining({
			result: {
				occurrence: iso,
				status: 'done',
				at: iso,
				by: 'box-job',
				note: 'box job: finding: found 3 issues'
			},
			note: expect.stringContaining('done: box job: finding: found 3 issues')
		})
	);
	const enqueued = {
		...wake,
		payload: {
			occurrence: iso,
			every_tz: 'UTC',
			box_job: { exit_code: 10, timed_out: false, status: 'finding' },
			finding: 'found 3 issues'
		}
	};
	expect(f.enqueue).toHaveBeenCalledTimes(1);
	expect(f.enqueue).toHaveBeenCalledWith(enqueued);
	expect(second).toEqual([{ phase: 'wake', wake: enqueued }]);
	record('TrackerRecurringService.tick', 'finding-job-settles-and-wakes', [
		{ name: 'finding job wakes with its text', input: { exit: 10 }, output: { wake: true } }
	]);
});

test('busy runner keeps work queued and quiet jobs do not wake', async () => {
	const busyJobs = runner(undefined, true);
	const busy = fixture(busyJobs);
	busy.repository.work.mockReturnValue([queuedWork()]);
	await serviceOf(busy).tick(busy.signal);
	expect(busy.repository.claim).not.toHaveBeenCalled();
	expect(busyJobs.start).not.toHaveBeenCalled();
	expect(busy.repository.settle).not.toHaveBeenCalled();
	expect(busy.enqueue).not.toHaveBeenCalled();
	const passing = fixture(runner({ code: 0, timedOut: false, output: 'all good\n' }));
	passing.repository.work.mockReturnValue([queuedWork({ wake_on: 'fail' })]);
	await serviceOf(passing).tick(passing.signal);
	expect(passing.repository.settle).toHaveBeenCalledTimes(1);
	expect(passing.repository.settle.mock.calls[0][1]).toEqual(
		expect.objectContaining({ result: expect.objectContaining({ status: 'done' }) })
	);
	expect(passing.enqueue).not.toHaveBeenCalled();
	const timed = fixture(runner({ code: 0, timedOut: true, output: '' }));
	timed.repository.work.mockReturnValue([queuedWork({ wake_on: 'fail' })]);
	await serviceOf(timed).tick(timed.signal);
	expect(timed.repository.settle.mock.calls[0][1]).toEqual(
		expect.objectContaining({
			result: expect.objectContaining({ status: 'failed', note: 'box job: timed out after 60s' })
		})
	);
	expect(timed.enqueue).toHaveBeenCalledTimes(1);
	const running = fixture(runner(undefined));
	running.repository.work.mockReturnValue([queuedWork()]);
	await serviceOf(running).tick(running.signal);
	expect(running.repository.settle).not.toHaveBeenCalled();
	record(tick, 'busy-runner-keeps-work-queued-and-quiet-jobs-do-not-wake', [
		{ name: 'busy runner leaves queued work', input: { busy: true }, output: { started: 0 } },
		{ name: 'passing fail-job does not wake', input: { exit: 0 }, output: { wake: false } },
		{ name: 'timed out fail-job wakes', input: { timedOut: true }, output: { wake: true } }
	]);
});
