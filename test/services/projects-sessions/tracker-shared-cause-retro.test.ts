import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import {
	stallAlertKind,
	trackerStallFields
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

test('multiple items hitting the same stall cause share one retro instead of creating one per item', () => {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const now = Date.UTC(2026, 11, 20, 10, 45, 0);
	const { store } = stallRetroRuntime(db, () => now);
	const items = new TrackerItemReadRepository(db);
	for (const id of ['itemaa0001', 'itembb0002', 'itemcc0003']) {
		store.appendLocal({
			itemId: id,
			fields: {
				title: `Task ${id}`,
				kind: 'task',
				project: 'harness',
				computer: 'daniel-primary-mbp'
			}
		});
	}
	store.appendLocal({
		itemId: 'itemaa0001',
		fields: trackerStallFields('abandoned', 'launch expired before startup', '5001')
	});
	store.appendLocal({
		itemId: 'itembb0002',
		fields: trackerStallFields('abandoned', 'launch expired before startup', '5002')
	});
	store.appendLocal({
		itemId: 'itemcc0003',
		fields: trackerStallFields('abandoned', 'launch expired before startup', '5003')
	});
	const retros = items
		.list({ status: 'all', limit: -1 })
		.filter(({ title }) => title?.startsWith('Retro: '));
	expect(retros).toHaveLength(1);
	const notes = retros[0].notes_log.map(({ text }) => text).join('\n');
	expect(notes).toContain('for itembb (Task itembb0002)');
	expect(notes).toContain('for itemcc (Task itemcc0003)');
	const stallAlerts = Object.values(readWatchdogAlerts(store)).filter(
		({ kind }) => kind === stallAlertKind
	);
	expect(stallAlerts).toHaveLength(1);
});

test('a distinct stall cause still creates its own separate retro', () => {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const now = Date.UTC(2026, 11, 20, 10, 45, 0);
	const { store } = stallRetroRuntime(db, () => now);
	const items = new TrackerItemReadRepository(db);
	for (const id of ['itemaa0001', 'itemdd0004']) {
		store.appendLocal({
			itemId: id,
			fields: {
				title: `Task ${id}`,
				kind: 'task',
				project: 'harness',
				computer: 'daniel-primary-mbp'
			}
		});
	}
	store.appendLocal({
		itemId: 'itemaa0001',
		fields: trackerStallFields('abandoned', 'launch expired before startup', '5001')
	});
	store.appendLocal({
		itemId: 'itemdd0004',
		fields: trackerStallFields('failed', 'session exited with status 137', '5004')
	});
	const retros = items
		.list({ status: 'all', limit: -1 })
		.filter(({ title }) => title?.startsWith('Retro: '));
	expect(retros).toHaveLength(2);
});
