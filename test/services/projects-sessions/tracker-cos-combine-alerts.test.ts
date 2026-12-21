import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	freshCosInbox,
	recordFoldedReceipts
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosFreshness';
import { cosMessage } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosMessage';
import {
	recordCosReceipts,
	unsentCosAlerts
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import type { TrackerWatchdogAlert } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog.types';

const now = Date.UTC(2026, 11, 21, 22, 0, 0);

function storeFixture() {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	return new TrackerPersistenceService(db, 'daniel-primary-mbp', { now: () => now });
}

function makeAlert(itemId: string, kind: string, reason: string, at = now): TrackerWatchdogAlert {
	return {
		id: `daniel-primary-mbp:${itemId}:${kind}:${at}`,
		host: 'daniel-primary-mbp',
		item_id: itemId,
		kind,
		reason,
		identity: `${itemId}:${reason}`,
		at
	};
}

function relatedAlertsFixture(): TrackerWatchdogAlert[] {
	const dep = (id: string, upstream: string, run: number, offset: number) =>
		makeAlert(
			id,
			'dependency-wait',
			`Waiting on ${upstream} (Hub): upstream run #${run} failed on daniel-primary-mbp. Check ${upstream} or unblock ${id.slice(0, 6)}.`,
			now + offset
		);
	const queue = (id: string, offset: number) =>
		makeAlert(
			id,
			'launch-queue-stuck',
			'Launch on daniel-primary-mbp has been queued for more than 30 minutes without a started run',
			now + offset
		);
	const area = (id: string, offset: number) =>
		makeAlert(
			id,
			'cos-message',
			'Waiting for area harness-hub: Claim belongs to another launch',
			now + offset
		);
	const stall = (id: string, retro: string, offset: number) =>
		makeAlert(
			id,
			'session-stall',
			`Stall on daniel-primary-mbp (failed): launch expired before startup · Retro ${retro}`,
			now + offset
		);
	return [
		dep('k1vasb1111', '2dc1pv', 5021, 0),
		dep('gkq1942222', '2dc1pv', 5021, 1000),
		dep('4kgn763333', '2dc1pv', 5021, 2000),
		dep('y4939v4444', '70v4h3', 5022, 3000),
		queue('q100001111', 4000),
		queue('q200002222', 5000),
		area('area001111', 6000),
		area('area002222', 7000),
		stall('stl0001111', '19e8a9', 8000),
		stall('stl0002222', '2ee412', 9000)
	];
}

test('related dependency-wait, launch-queue-stuck, cos-message, and stall alerts combine into one message per cause', () => {
	const store = storeFixture();
	const alerts = relatedAlertsFixture();
	const inbox = freshCosInbox(store, alerts, now + 60_000);
	expect(inbox.open).toHaveLength(5);

	const dep2dc = inbox.open.find(({ item_id }) => item_id === 'k1vasb1111');
	expect(dep2dc?.also).toEqual(['gkq1942222', '4kgn763333']);
	expect(cosMessage([dep2dc!])).toContain('[k1vasb,gkq194,4kgn76]');
	expect(inbox.open.find(({ item_id }) => item_id === 'y4939v4444')?.also).toBeUndefined();
	expect(inbox.open.find(({ item_id }) => item_id === 'q100001111')?.also).toEqual(['q200002222']);
	expect(inbox.open.find(({ item_id }) => item_id === 'area001111')?.also).toEqual(['area002222']);
	expect(inbox.open.find(({ item_id }) => item_id === 'stl0001111')?.also).toEqual(['stl0002222']);

	// Delivering the carriers records receipts for every folded alert too.
	recordCosReceipts(store, inbox.open, inbox.open);
	recordFoldedReceipts(store, inbox);
	expect(unsentCosAlerts(store, alerts)).toEqual([]);
});

test('chief-review decisions stay separate even when text matches', () => {
	const store = storeFixture();
	const alerts = [
		makeAlert('rev0001111', 'chief-review', 'Approve production release?', now),
		makeAlert('rev0002222', 'chief-review', 'Approve production release?', now + 1000)
	];
	const inbox = freshCosInbox(store, alerts, now + 60_000);
	expect(inbox.open).toHaveLength(2);
	expect(inbox.open.every((entry) => entry.also === undefined)).toBe(true);
});
