import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { TrackerHostProcessError } from '../../src/adapters/projects-sessions/tracker-host-process-adapter/TrackerHostProcessError';
import { trackerThrownStartError } from '../../src/services/projects-sessions/trackerStartError';
import { TrackerDispatcherService } from '../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import type { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { fixturePolicy } from './trackerDispatcherFixture';

const lost = 'abandoned1';
const queued = 'abandoned2';
const recovered = 'abandoned3';
const closed = 'abandoned4';
const stopped = 'abandoned5';
const exhaustedId = 'exhausted6';
const seeded = [lost, queued, recovered, closed, stopped];

export async function verifyAbandonedRunEscalation(
	runtime: TrackerNativeRuntimeService,
	signal: AbortSignal,
	trace: string,
	advance: (elapsed: number) => void
) {
	const { insert, now } = seedAbandonedAttempts(runtime);
	const isFixtureAlert = ({ item_id, kind }: { item_id: string; kind: string }) =>
		kind === 'abandoned-run' && seeded.includes(item_id);
	const alerts = () => runtime.watchdog!.alerts().filter(isFixtureAlert);
	advance(4 * 60_000);
	await runtime.watchdog!.tick(signal);
	expect(alerts()).toEqual([]);
	advance(60_000);
	await runtime.watchdog!.tick(signal);
	expect(
		alerts()
			.map(({ item_id }) => item_id)
			.sort(),
		'abandoned work must reach Chief of Staff'
	).toEqual([lost, queued]);
	advance(60_000);
	await runtime.watchdog!.tick(signal);
	const delivered = readFileSync(trace, 'utf8')
		.split('\n')
		.filter(Boolean)
		.flatMap((line) => JSON.parse(line).alerts ?? [])
		.filter(isFixtureAlert);
	expect(delivered.map(({ item_id, host }) => [item_id, host]).sort()).toEqual([
		[lost, 'harbor-mbp-2'],
		[queued, 'harbor-mbp-2']
	]);
	insert.run(52, lost, 'running', null, null, now + 1, runtime.now(), null);
	await runtime.watchdog!.tick(signal);
	expect(alerts().map(({ item_id }) => item_id)).toEqual([queued]);
	await verifyExhaustedPreStartEscalation(runtime, signal, advance);
}

async function verifyExhaustedPreStartEscalation(
	runtime: TrackerNativeRuntimeService,
	signal: AbortSignal,
	advance: (elapsed: number) => void
) {
	const [firstId, secondId] = await runTwoPreStartFailures(runtime, advance);
	runtime.store.appendLocal({
		itemId: exhaustedId,
		fields: { schedule_off: 1, schedule_hold_reason: 'umbrella launch hold' }
	});
	await runtime.watchdog!.tick(signal);
	await runtime.watchdog!.tick(signal);
	const exhaustedAlerts = runtime
		.watchdog!.alerts()
		.filter(({ item_id, kind }) => item_id === exhaustedId && kind === 'abandoned-run');
	expect(exhaustedAlerts).toHaveLength(1);
	const reason = exhaustedAlerts[0].reason;
	expect(reason).toContain(`#${firstId}`);
	expect(reason).toContain(`#${secondId}`);
	expect(reason).toContain('[phase=tmux-launch cause=open-pipes]');
	expect(reason).toContain('Active holds: schedule: umbrella launch hold');
	expect(reason).toContain(`tracker launch ${exhaustedId.slice(0, 6)}`);
	expect(reason).not.toMatch(/SECRET_ARG_VAL|SECRET_ENV_VAL|SECRET_STDOUT/);
}

async function runTwoPreStartFailures(
	runtime: TrackerNativeRuntimeService,
	advance: (elapsed: number) => void
): Promise<[number, number]> {
	const token = 'exhausted-token-1';
	runtime.store.appendLocal({
		itemId: exhaustedId,
		fields: {
			title: 'Synthetic two-attempt pre-start failure',
			kind: 'task',
			status: 'open',
			computer: runtime.store.node,
			auto: token,
			launch_source: 'manual',
			launch_target: runtime.store.node
		}
	});
	const dispatcher = new TrackerDispatcherService(
		new TrackerDispatchRepository(runtime.store),
		fixturePolicy(() => runtime.now(), { node: runtime.store.node })
	);
	const thrown = trackerThrownStartError(
		new TrackerHostProcessError('Tracker host command did not complete', {
			phase: 'tmux-launch',
			causeCode: 'open-pipes',
			cause: new Error('ARG=--token=SECRET_ARG_VAL ENV=SECRET_ENV_VAL RAW=SECRET_STDOUT')
		})
	);
	expect(thrown.reason).toContain('[phase=tmux-launch cause=open-pipes]');
	expect(thrown.reason).not.toMatch(/SECRET_ARG_VAL|SECRET_ENV_VAL|SECRET_STDOUT/);
	const first = await expirePreStartAttempt(
		dispatcher,
		() => dispatcher.claim(exhaustedId, token),
		thrown,
		advance
	);
	if (!first.retry) throw new Error('expected second retry attempt');
	const second = await expirePreStartAttempt(
		dispatcher,
		() => dispatcher.prepare(exhaustedId, first.retry!),
		thrown,
		advance
	);
	return [first.run.id, second.run.id];
}

async function expirePreStartAttempt(
	dispatcher: TrackerDispatcherService,
	reserve: () => ReturnType<TrackerDispatcherService['claim']>,
	thrown: ReturnType<typeof trackerThrownStartError>,
	advance: (elapsed: number) => void
) {
	const reserved = await reserve();
	if (reserved.status !== 'start') throw new Error('expected start reservation');
	const pending = await dispatcher.record(exhaustedId, reserved.run, thrown);
	if (pending.status !== 'recorded') throw new Error('expected pending record');
	advance(5 * 60_000);
	const expired = await dispatcher.record(exhaustedId, pending.run, { type: 'never-started' });
	if (expired.status !== 'recorded') throw new Error('expected abandoned record');
	expect(expired.run.outcome).toBe('abandoned');
	expect(expired.run.failure_reason).toContain('[phase=tmux-launch cause=open-pipes]');
	return expired;
}

function seedAbandonedAttempts(runtime: TrackerNativeRuntimeService) {
	const now = runtime.now();
	const insert = runtime.store.database.prepare(
		`INSERT INTO remote_runs (node,id,item_id,state,outcome,failure_reason,queued_at,started_at,ended_at)
		VALUES ('harbor-mbp-2',?,?,?,?,?,?,?,?)`
	);
	for (const [index, itemId] of seeded.entries()) {
		runtime.store.appendLocal({
			itemId,
			fields: {
				title: 'Abandoned remote task',
				kind: 'task',
				status: itemId === closed ? 'done' : 'in_progress'
			}
		});
		insert.run(
			40 + index,
			itemId,
			'finished',
			'abandoned',
			itemId === stopped ? 'stopped by operator' : 'Final report: idle at composer',
			now - 120_000,
			now - 60_000,
			now
		);
	}
	insert.run(50, queued, 'queued', null, null, now + 1, null, null);
	insert.run(51, recovered, 'running', null, null, now + 1, now + 1, null);
	return { insert, now };
}
