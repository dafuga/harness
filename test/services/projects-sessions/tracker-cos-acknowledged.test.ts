import { expect, test } from 'vitest';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { recordWatchdogAlert } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import type { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	confirmRepeatedAlertKeepsAge,
	cosDeliveryFixture,
	minute,
	noon,
	replayCosAlert
} from '../../support/trackerCosDeliveryFixture';
import { cosChannel as channel, recordReplayRuns } from './watchdog-fixtures';

const itemId = 'design0001';
function raise(store: TrackerPersistenceService, reason: string, at: number, kind = 'alert') {
	recordWatchdogAlert(
		store,
		{ itemId, kind, key: `${itemId}:${kind}:${reason}`, reason, identity: reason },
		at
	);
}

async function withItem(
	prove: (ports: {
		store: TrackerPersistenceService;
		change(at: number, fields: Record<string, string | number | null>): void;
	}) => Promise<void>,
	id = itemId
) {
	let clock = noon;
	await cosDeliveryFixture(
		async ({ store }) => {
			const change = (at: number, fields: Record<string, string | number | null>) => {
				clock = at;
				store.appendLocal({ itemId: id, fields });
			};
			change(noon - 60 * minute, { title: 'Design pass', kind: 'task', status: 'in_progress' });
			await prove({ store, change });
		},
		undefined,
		() => clock
	);
}
const batches = Array.from({ length: 11 }, (_, index) => `BATCH READY ${index + 1}`);
for (const [name, fields] of [
	['tracker resolve', { resolved: 1, answered_at: new Date(noon).toISOString() }],
	['tracker resolve with an open next step', { answered_at: new Date(noon).toISOString() }],
	['tracker done', { status: 'done' }],
	['tracker ignore', { status: 'ignored' }]
] as const)
	test(`${name} retires the alerts still queued behind the first batch`, () =>
		withItem(async ({ store, change }) => {
			batches.forEach((reason, index) => raise(store, reason, noon - (20 - index) * minute));
			const cos = channel(store);
			await cos.run(noon - minute);
			expect(cos.sent).toEqual(batches.slice(0, 4));
			change(noon, fields);
			expect(cos.alerts()).toEqual([]);
			await cos.run(noon + 5 * minute);
			await cos.run(noon + 40 * minute);
			expect(cos.sent).toEqual(batches.slice(0, 4));
		}));

test('an alert whose delivery was never proven is not sent again once resolved', async () => {
	await withItem(async ({ store, change }) => {
		let accept = false;
		const cos = channel(store, () => accept);
		raise(store, 'WRONG MODEL', noon - 10 * minute);
		await cos.run(noon - 9 * minute);
		change(noon, { resolved: 1, answered_at: new Date(noon).toISOString() });
		await cos.run(noon + minute);
		accept = true;
		await cos.run(noon + 2 * minute);
		expect(cos.sent).toEqual([]);
	});
	await replayLateAlerts();
	await replayFinishedRunAlerts();
});

async function replayLateAlerts() {
	await withItem(async ({ store, change }) => {
		const reason = 'CoS: confirm primary readback for the 0.1.5 tarball.';
		replayCosAlert(store, { itemId: '584ex6', kind: 'cos-message', reason }, noon - minute);
		const cos = channel(store, undefined, () => {
			change(noon, { resolved: 1, needs_daniel: 0, answered_at: new Date(noon).toISOString() });
		});
		await cos.run(noon);
		expect.soft(cos.sent, '584ex6 answered during receipt lookup').toEqual([]);
	}, '584ex6');
	await replayResumeAlert();
	await withItem(async ({ store, change }) => {
		const reason = 'Test drill: payer balance below threshold.';
		change(noon - 3 * minute, { needs_daniel: 1, question: reason });
		replayCosAlert(store, { itemId: 'eha6tr', reason }, noon - 2 * minute);
		change(noon, { needs_daniel: 0, question: null });
		const cos = channel(store);
		await cos.run(noon + minute);
		expect.soft(cos.sent, 'eha6tr drill unflagged and cleared').toEqual([]);
		replayCosAlert(
			store,
			{ itemId: 'eha6tr', reason: 'Test drill: RAM top-up paused.' },
			noon + 2 * minute
		);
		change(noon + 3 * minute, { 'note+': 'TEST complete: RAM top-up resumed.' });
		await cos.run(noon + 4 * minute);
		expect.soft(cos.sent, 'eha6tr drill superseded by its completion note').toEqual([]);
	}, 'eha6tr');
}

async function replayResumeAlert() {
	await withItem(async ({ store }) => {
		const reason = 'Resume at 12:05 today';
		replayCosAlert(store, { itemId: 'n7d3cb', reason }, noon);
		const cos = channel(store);
		await cos.run(noon + 6 * minute);
		expect.soft(cos.sent, 'n7d3cb scheduled time passed inside the default TTL').toEqual([]);
		const earlier = cos.sent.length;
		ensureTrackerRunSchema(store.database);
		store.database.exec(`INSERT INTO runs (item_id,rung,cli,model,state,queued_at,started_at)
			VALUES ('n7d3cb','sol','codex','fixture','running',${noon + 4 * minute},${noon + 4 * minute})`);
		replayCosAlert(store, { itemId: 'n7d3cb', reason: 'Resume the accepted proof' }, noon + minute);
		await cos.run(noon + 7 * minute);
		expect
			.soft(cos.sent.slice(earlier), 'n7d3cb resumed run superseded the pending reminder')
			.toEqual([]);
	}, 'n7d3cb');
}

async function replayFinishedRunAlerts() {
	await withItem(async ({ store, change }) => {
		change(noon - 15 * minute, {
			priority: 'urgent',
			status: 'blocked',
			blocked_reason: 'Waiting for the linked release'
		});
		recordReplayRuns(store);
		const raiseForRun = (reason: string, at: number) =>
			recordWatchdogAlert(
				store,
				{ itemId: '78ceb9', kind: 'alert', key: reason, reason, identity: `legacy:${reason}` },
				at
			);
		raiseForRun('Process blocker on the earlier check', noon - 10 * minute);
		raiseForRun('Landing coordination question for the earlier queue', noon - 3 * minute);
		raiseForRun('Production is down', noon - 2 * minute);
		raiseForRun('Need your decision on the new release', noon + minute);
		const expected = ['Production is down', 'Need your decision on the new release'];
		const cos = channel(store);
		await cos.run(noon + 2 * minute);
		expect.soft(cos.sent, 'finished run must retire superseded coordination').toEqual(expected);
		change(noon + 3 * minute, { status: 'in_progress' });
		raiseForRun('Earlier queue coordination', noon - minute);
		raiseForRun('Earlier device pairing handoff', noon - 20 * minute);
		raiseForRun('Current replacement run update', noon + 4 * minute);
		const restarted = channel(store);
		await restarted.run(noon + 5 * minute);
		await restarted.run(noon + 6 * minute);
		expect(restarted.sent, 'only the current run can send after restarting').toEqual([
			'Current replacement run update'
		]);
	}, '78ceb9');
}

test('a retired alert stays quiet when its finished item reopens', () =>
	withItem(async ({ store, change }) => {
		raise(store, 'Old progress', noon - minute);
		change(noon, { status: 'done' });
		const cos = channel(store);
		await cos.run(noon + minute);
		change(noon + 2 * minute, { status: 'in_progress' });
		await cos.run(noon + 3 * minute);
		expect(cos.sent).toEqual([]);
	}));

test('an alert raised after the item was finished or resolved is new and goes out once', () =>
	withItem(async ({ store, change }) => {
		change(noon, { status: 'done', resolved: 1, answered_at: new Date(noon).toISOString() });
		raise(store, 'Monitor still failing', noon + minute);
		const cos = channel(store);
		await cos.run(noon + 2 * minute);
		await cos.run(noon + 3 * minute);
		expect(cos.sent).toEqual(['Monitor still failing']);
	}));

test('leaked panes and exposed credentials are not retired by finishing their item', () =>
	withItem(async ({ store, change }) => {
		raise(store, 'Finished run pane is still open', noon - minute, 'finished-run-pane');
		raise(store, 'A token was exposed', noon - minute, 'credential exposure: fixture');
		change(noon, { status: 'done' });
		const cos = channel(store);
		await cos.run(noon + minute);
		expect(cos.sent).toHaveLength(2);
	}));

test('receipts outlast more than a thousand later deliveries', () =>
	withItem(async ({ store }) => {
		raise(store, 'Early alert', noon - minute);
		const cos = channel(store);
		await cos.run(noon);
		const later = Array.from({ length: 1500 }, (_, index) => `later:${index}`);
		const kept = JSON.parse(store.getMeta('watchdog_cos_sent')!) as string[];
		store.writeMeta({ watchdog_cos_sent: JSON.stringify([...kept, ...later]) });
		raise(store, 'Another alert', noon + minute);
		await cos.run(noon + 2 * minute);
		await cos.run(noon + 3 * minute);
		expect(cos.sent).toEqual(['Early alert', 'Another alert']);
		store.writeMeta({ watchdog_alerts: '{}' });
		await confirmRepeatedAlertKeepsAge(store, itemId);
		raise(store, 'Early alert', noon + 4 * minute);
		raise(store, 'Expired ordinary alert', noon - 121 * minute);
		raise(store, 'Production is down', noon - 121 * minute);
		const restarted = channel(store);
		await restarted.run(noon + 5 * minute);
		expect(
			restarted.sent,
			'dedupe after requeue and default TTL with an emergency exception'
		).toEqual(['Production is down']);
	}));
