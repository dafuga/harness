import { expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { ensureTrackerRunSchema } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';

const incident = Date.UTC(2026, 10, 27, 16, 26);
const minute = 60_000;
const parent = '4bpk9gsqex';
const viewer = 'hbmb8g0001';
const spotlight = '17z1s70001';
const consumer = 'bbwxfs0001';
const reason = 'Waiting on MB2 / exact PR #442 check';

export async function replayUrgentWorkstream(
	prove: (fixture: ReturnType<typeof urgentWorkstreamFixture>) => void | Promise<void>
) {
	const database = new DatabaseSync(':memory:');
	try {
		await prove(urgentWorkstreamFixture(database));
	} finally {
		database.close();
	}
}

function urgentWorkstreamFixture(database: DatabaseSync) {
	let clock = incident;
	const store = new TrackerPersistenceService(database, 'daniel-primary-mbp', { now: () => clock });
	ensureTrackerRunSchema(database);
	const items = new TrackerItemReadRepository(database, () => clock);
	const write = (itemId: string, fields: Record<string, string>) =>
		store.appendLocal({ itemId, fields });
	const now = (minutes: number) => (clock = incident + minutes * minute);
	const block = (id: string) =>
		write(id, { status: 'blocked', blocked_reason: reason, 'note+': `blocked: ${reason}` });
	const note = (id: string, text: string) => write(id, { 'note+': text });
	const progress = (id: string, text: string) =>
		write(id, { status: 'in_progress', workstream_evidence: text, 'note+': text });
	seedIncident(write);
	block(viewer);
	block(consumer);
	const run = (id: string, state: 'queued' | 'running') => recordRun(database, id, state, clock);
	const observe = (id: number) =>
		database
			.prepare('UPDATE runs SET activity_at = ?, observed_at = ? WHERE id = ?')
			.run(clock, clock, id);
	const done = (id: string) => write(id, { status: 'done', 'note+': 'Verified complete' });
	run(parent, 'running');
	run(consumer, 'running');
	return {
		run,
		observe,
		done,
		clock: () => clock,
		store,
		database,
		now,
		parent,
		viewer,
		spotlight,
		consumer,
		block,
		note,
		progress,
		digest: () => items.digest(clock),
		digestText: () => items.digestText(clock)
	};
}

function recordRun(database: DatabaseSync, id: string, state: 'queued' | 'running', at: number) {
	const created = database
		.prepare(
			'INSERT INTO runs (item_id, rung, cli, model, state, queued_at, started_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id'
		)
		.get(id, 'sol', 'codex', 'fixture', state, at, state === 'running' ? at : null) as {
		id: number;
	};
	return created.id;
}

function seedIncident(write: (id: string, fields: Record<string, string>) => unknown) {
	const create = (id: string, title: string, owner: string, fields = {}) =>
		write(id, {
			title,
			owner,
			status: 'open',
			created_at: new Date(incident).toISOString(),
			...fields
		});
	create(parent, 'Secure login containers', 'Chief of Staff', {
		priority: 'urgent',
		status: 'in_progress',
		workstream: JSON.stringify({
			review_at: new Date(incident + 4 * 60 * minute).toISOString(),
			dependencies: [
				{ id: viewer, action: 'Retry the exact #442 check' },
				{ id: consumer, action: 'Validate integrated acceptance' },
				{
					id: spotlight,
					action: 'Review Spotlight defer',
					defer: {
						reason: 'Wait until Daniel is at MB2',
						review_at: new Date(incident + 3 * 60 * minute).toISOString()
					},
					optional: true
				}
			]
		})
	});
	create(viewer, 'PR #442 viewer gate', 'Viewer owner');
	create(spotlight, 'Spotlight bootstrap', 'MB2 owner');
	create(consumer, 'Integrated acceptance', 'Consumer owner');
}

export function verifyUrgentWorkstream() {
	return replayUrgentWorkstream(async (fixture) => {
		verifyBoundary(fixture);
		await verifyEpisodes(fixture);
	});
}

function verifyBoundary({
	digest,
	digestText,
	now,
	parent,
	viewer,
	spotlight,
	block,
	note,
	run
}: ReturnType<typeof urgentWorkstreamFixture>) {
	now(119);
	expect(digest().urgent_workstreams ?? []).toEqual([]);
	note(viewer, 'Cosmetic restatement: waiting on MB2');
	block(viewer);
	run(viewer, 'queued');
	now(120);
	expect(digest().daniel_decisions).toEqual([]);
	expect(digest().urgent_workstreams).toMatchObject([
		{
			id: parent,
			owner: 'Chief of Staff',
			blocker: { id: viewer, reason },
			next: { id: viewer, owner: 'Viewer owner', action: 'Retry the exact #442 check' },
			evidence: { id: viewer, text: reason },
			holds: [{ id: spotlight, overdue: false }]
		}
	]);
	expect(digestText()).toMatch(/URGENT WORKSTREAMS[\s\S]*Retry the exact #442 check/);
}

async function verifyEpisodes(fixture: ReturnType<typeof urgentWorkstreamFixture>) {
	const { digest, now, parent, viewer, spotlight, block, progress, run, observe, done } = fixture;
	const { sent, publish, alerts } = await capturedWatchdog(fixture);
	await publish();
	now(130);
	block(viewer);
	await publish();
	expect(sent).toHaveLength(1);
	now(150);
	progress(viewer, 'Exact PR #442 check passed on MB2');
	expect(digest().urgent_workstreams).toEqual([]);
	await publish();
	expect(alerts()).toEqual([]);
	const healthy = run(viewer, 'running');
	now(179);
	observe(healthy);
	expect(digest().urgent_workstreams).toEqual([]);
	now(180);
	expect(digest().urgent_workstreams).toMatchObject([
		{ id: parent, next: { id: spotlight }, holds: [{ id: spotlight, overdue: true }] }
	]);
	await publish();
	await publish();
	expect(sent).toHaveLength(2);
	expect(new Set(sent).size).toBe(2);
	done(parent);
	await publish();
	expect(digest().urgent_workstreams).toEqual([]);
	expect(alerts()).toEqual([]);
}

async function capturedWatchdog({ store, clock }: ReturnType<typeof urgentWorkstreamFixture>) {
	const { urgentWorkstreamAlerts } =
		await import('../../src/services/projects-sessions/tracker-native-runtime-service/trackerUrgentWorkstreamAlerts');
	const { sendWatchdogAlerts } =
		await import('../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos');
	const sent: string[] = [];
	const driver = {
		scan: async () => null,
		nudge: async () => false,
		send: async (alerts: readonly { id: string }[]) => {
			sent.push(...alerts.map(({ id }) => id));
			return true;
		}
	};
	const alerts = () => urgentWorkstreamAlerts(store, clock());
	const publish = () => sendWatchdogAlerts(store, driver, alerts(), AbortSignal.timeout(1000));
	return { sent, alerts, publish };
}
