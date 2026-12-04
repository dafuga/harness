import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import type { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { measureWorkload } from './measureWorkload';

const missingId = 'forgotten1';
const pausedId = 'paused0001';
const orphanId = 'orphan0001';
const liveId = 'live000001';
const minute = 60_000;

export function verifyUrgentWorkAlerts(
	runtime: TrackerNativeRuntimeService,
	receipts: string,
	advance: (elapsed: number) => void
) {
	return measureWorkload(
		'service.projects-sessions-tracker-native-runtime',
		'urgent-work-watchdog',
		() => verifyUrgentWork(runtime, receipts, advance)
	);
}

async function verifyUrgentWork(
	runtime: TrackerNativeRuntimeService,
	receipts: string,
	advance: (elapsed: number) => void
) {
	const { store } = runtime;
	const signal = new AbortController().signal;
	seedUrgentWorkItems(runtime);
	const insert = store.database.prepare(
		`INSERT INTO remote_runs(node,id,item_id,cli,state,queued_at,started_at,ended_at,outcome)
		 VALUES ('harbor-mbp-2',?,?,'codex',?,?,?,?,?)`
	);
	const start = runtime.now() - 10 * minute;
	insert.run(2021, missingId, 'finished', start, start, runtime.now(), 'abandoned');
	insert.run(2022, pausedId, 'finished', start, start, runtime.now(), 'abandoned');
	insert.run(2023, liveId, 'running', start, start, null, null);
	operatorPause(runtime);
	advance(minute);
	await runtime.watchdog!.tick(signal);
	const urgentAlerts = () =>
		runtime.watchdog!.alerts().filter(({ kind }) => kind === 'urgent-launch-queue-stuck');
	expect.soft(urgentAlerts()).toHaveLength(3);
	expect.soft(urgentAlerts()).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				item_id: pausedId,
				reason: expect.stringContaining('paused by operator')
			}),
			expect.objectContaining({
				item_id: missingId,
				reason: expect.stringContaining('no live run')
			}),
			expect.objectContaining({
				item_id: orphanId,
				reason: expect.stringContaining('no live run')
			})
		])
	);
	advance(minute);
	await runtime.watchdog!.tick(signal);
	expect(urgentReceipts(receipts)).toHaveLength(3);
	insert.run(2024, missingId, 'running', runtime.now(), runtime.now(), null, null);
	// Recovery can reopen an item while the pause still applies.
	store.appendLocal({ itemId: pausedId, fields: { status: 'open' } });
	store.appendLocal({ itemId: orphanId, fields: { status: 'done' } });
	store.appendLocal({ itemId: 'open000001', fields: { status: 'done' } });
	advance(minute);
	await runtime.watchdog!.tick(signal);
	expect(urgentAlerts()).toMatchObject([{ item_id: pausedId }]);
	advance(24 * 60 * minute);
	await runtime.watchdog!.tick(signal);
	expect(urgentAlerts()).toEqual([]);
	expect(urgentReceipts(receipts)).toHaveLength(3);
	await verifyNeverStartedUrgentWork(runtime, advance);
}

async function verifyNeverStartedUrgentWork(
	runtime: TrackerNativeRuntimeService,
	advance: (elapsed: number) => void
) {
	const id = 'xpv9zt7tb9';
	const future = 'urgentfut1';
	const { store } = runtime;
	for (const itemId of [id, future]) {
		store.appendLocal({
			itemId,
			fields: {
				title: 'Harness: main is red by itself',
				kind: 'task',
				status: 'open',
				priority: 'urgent',
				schedule_off: 1,
				schedule_hold_reason: 'Automatic launch paused by operator',
				...(itemId === future && { due: new Date(runtime.now() + 60 * minute).toISOString() })
			}
		});
	}
	const alerts = () =>
		runtime.watchdog!.alerts().filter(({ item_id }) => [id, future].includes(item_id));
	const signal = new AbortController().signal;
	advance(15 * minute);
	await runtime.watchdog!.tick(signal);
	expect.soft(alerts()).toEqual([]);
	advance(minute);
	await runtime.watchdog!.tick(signal);
	expect.soft(alerts()).toMatchObject([
		{
			item_id: id,
			kind: 'urgent-launch-queue-stuck',
			reason: expect.stringContaining('15 minutes')
		}
	]);
	store.database
		.prepare(
			`INSERT INTO remote_runs(node,id,item_id,state,queued_at,started_at)
			VALUES ('harbor-mbp-2',2025,?,'running',?,?)`
		)
		.run(id, runtime.now(), runtime.now());
	advance(minute);
	await runtime.watchdog!.tick(signal);
	expect(alerts()).toEqual([]);
}

function seedUrgentWorkItems({ store }: TrackerNativeRuntimeService) {
	for (const itemId of [
		missingId,
		pausedId,
		liveId,
		orphanId,
		'open000001',
		'normal0001',
		'optedout01'
	]) {
		store.appendLocal({
			itemId,
			fields: {
				title: itemId,
				kind: 'task',
				status: itemId === 'open000001' ? 'open' : 'in_progress',
				priority: itemId === 'normal0001' ? 'normal' : 'urgent',
				computer: 'harbor-mbp-2',
				...(itemId === 'optedout01' && { status: 'open', schedule_off: 1, schedule_never: 1 })
			}
		});
	}
}

function operatorPause(runtime: TrackerNativeRuntimeService) {
	runtime.store.appendLocal({
		itemId: pausedId,
		fields: {
			auto: null,
			schedule_off: 1,
			schedule_hold_reason: 'Automatic launch paused by operator'
		}
	});
}

function urgentReceipts(receipts: string): unknown[] {
	return readFileSync(receipts, 'utf8')
		.trim()
		.split('\n')
		.flatMap((line) => JSON.parse(line).alerts ?? [])
		.filter(({ kind }) => kind === 'urgent-launch-queue-stuck');
}
