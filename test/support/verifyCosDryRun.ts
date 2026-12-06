import { DatabaseSync } from 'node:sqlite';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import { fixtureTrackerJson, trackerFixtureEnv, trackerProcess } from './trackerNodeProcess';
import type { TrackerNodeFixture } from './trackerNodeProcess.types';

export function verifyCosDryRun(fixture: TrackerNodeFixture, id: string, visible = true): void {
	const script = process.env.HARNESS_TRACKER_TEST_COS_SCRIPT;
	if (!script) return;
	const env = trackerFixtureEnv(fixture);
	const local = join(env.HOME, '.local');
	const state = join(local, 'state');
	const bin = join(local, 'bin');
	mkdirSync(state, { recursive: true });
	mkdirSync(bin, { recursive: true });
	const seen = join(state, 'cos-tracker-alert.seen.json');
	if (!existsSync(seen)) writeFileSync(seen, '[]', { mode: 0o600 });
	const shim = join(bin, 'tracker');
	if (!existsSync(shim)) symlinkSync(resolve('scripts/tracker-shim.sh'), shim);
	const result = spawnSync('/usr/bin/python3', [script, '--dry-run'], {
		encoding: 'utf8',
		env,
		timeout: 8_000
	});
	expect(result.status).toBe(0);
	const count = Number(visible);
	expect(result.stdout).toContain(`${count} flagged, ${count} new:`);
	const question = `[${id.slice(0, 6)}]`;
	if (visible) {
		expect(result.stdout).toContain(question);
		expect(result.stdout).toContain('Is the fixture ready?');
	} else {
		expect(result.stdout).not.toContain(question);
		expect(result.stdout).not.toContain('Is the fixture ready?');
	}
	expect(readFileSync(seen, 'utf8')).toBe('[]');
}

export async function qualifyWatchdogInbox(tracker: TrackerNodeFixture) {
	const target = 'spokerun22';
	const alerts = () => fixtureTrackerJson(tracker, ['watchdog', 'alerts']);
	await fixtureTrackerJson(tracker, ['alert', target, 'Fixture peer-only coordination', '--peer']);
	expect(await alerts()).not.toEqual(
		expect.arrayContaining([expect.objectContaining({ reason: 'Fixture peer-only coordination' })])
	);
	const item = await fixtureTrackerJson(tracker, ['show', target]);
	expect(item.notes_log).toContainEqual(
		expect.objectContaining({
			text: expect.stringMatching(/synthetic-spoke#22.*Fixture peer-only coordination/)
		})
	);
	const noPeer = await fixtureTrackerJson(tracker, ['add', 'Fixture without a run']);
	expect(
		(await trackerProcess(tracker, ['alert', noPeer.id, 'Nobody should get this', '--peer']).exited)
			.code
	).toBe(1);
	expect(await alerts()).not.toEqual(
		expect.arrayContaining([expect.objectContaining({ reason: 'Nobody should get this' })])
	);
	const reason = 'Fixture monitor alert for acknowledgment';
	await fixtureTrackerJson(tracker, ['alert', target, reason]);
	const row = (await alerts()).find((entry: { reason: string }) => entry.reason === reason);
	expect(row?.receipt).toMatch(/^[a-f0-9]{24}$/);
	const ack = () => fixtureTrackerJson(tracker, ['watchdog', 'ack', row.receipt]);
	expect(await ack()).toMatchObject({ receipt: row.receipt, acknowledged: true });
	expect(await ack()).toMatchObject({ receipt: row.receipt, acknowledged: true });
	expect(await alerts()).not.toContainEqual(expect.objectContaining({ reason }));
	await fixtureTrackerJson(tracker, ['alert', target, 'Fixture later monitor alert']);
	expect(await alerts()).toContainEqual(
		expect.objectContaining({ reason: 'Fixture later monitor alert' })
	);
}

export function seedSpokeRun({ config }: TrackerNodeFixture) {
	const database = new DatabaseSync(config.database);
	try {
		const store = new TrackerPersistenceService(database, config.node);
		new TrackerDispatchRepository(store);
		store.appendLocal({
			itemId: 'spokerun22',
			fields: {
				title: 'Synthetic running spoke item',
				status: 'in_progress',
				kind: 'task',
				auto: 'spoke-token'
			}
		});
		const now = Date.now();
		database
			.prepare(
				`INSERT INTO runs (id, item_id, auto_token, rung, cli, model, state, queued_at, started_at, tmux)
			VALUES (22, 'spokerun22', 'spoke-token', 'sol', 'codex', 'gpt-6.2-sol', 'running', ?, ?, 'peer-fixture')`
			)
			.run(now, now);
	} finally {
		database.close();
	}
}
