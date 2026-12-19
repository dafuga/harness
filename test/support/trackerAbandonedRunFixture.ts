import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import type { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';

const lost = 'abandoned1';
const queued = 'abandoned2';
const recovered = 'abandoned3';
const closed = 'abandoned4';
const stopped = 'abandoned5';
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
