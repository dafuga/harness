import { expect, test } from 'vitest';
import { trackerCosRound } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
import { recordWatchdogAlert } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import type { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { cosDeliveryFixture, minute, noon } from '../../support/trackerCosDeliveryFixture';

const itemId = 'design0001';
const signal = new AbortController().signal;

/** One Chief of Staff channel that takes four alerts a message, like the real pane. */
function channel(store: TrackerPersistenceService, accept: () => boolean = () => true) {
	let now = noon;
	const sent: string[] = [];
	const driver = {
		batchLimit: 4,
		scan: async () => null,
		nudge: async () => false,
		async send(alerts: readonly { reason: string }[]) {
			if (!accept()) return false;
			sent.push(...alerts.map(({ reason }) => reason));
			return true;
		}
	};
	const round = trackerCosRound(store, driver, {
		now: () => now,
		local: () => Object.values(readWatchdogAlerts(store))
	});
	return {
		sent,
		alerts: () => round.alerts().map(({ reason }) => reason),
		async run(at: number) {
			now = at;
			await round.run(signal, true);
		}
	};
}

function raise(store: TrackerPersistenceService, reason: string, at: number, kind = 'alert') {
	recordWatchdogAlert(
		store,
		{ itemId, kind, key: `${itemId}:${kind}:${reason}`, reason, identity: reason },
		at
	);
}

/** Item changes carry the clock of the moment they were made. */
async function withItem(
	prove: (ports: {
		store: TrackerPersistenceService;
		change(at: number, fields: Record<string, string | number | null>): void;
	}) => Promise<void>
) {
	// The store stamps each change with this clock, so the item starts an hour before noon.
	let clock = noon - 60 * minute;
	await cosDeliveryFixture(
		async ({ store }) => {
			const change = (at: number, fields: Record<string, string | number | null>) => {
				clock = at;
				store.appendLocal({ itemId, fields });
			};
			change(clock, { title: 'Design pass', kind: 'task', status: 'in_progress' });
			await prove({ store, change });
		},
		'fixture-hub',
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
			// Session health alerts, which queue one by one. One item's messages go out as its newest.
			batches.forEach((reason, index) =>
				raise(store, reason, noon - (20 - index) * minute, 'overdue')
			);
			const cos = channel(store);
			await cos.run(noon - minute);
			expect(cos.sent).toEqual(batches.slice(0, 4));
			change(noon, fields);
			expect(cos.alerts()).toEqual([]);
			await cos.run(noon + 5 * minute);
			await cos.run(noon + 40 * minute);
			expect(cos.sent).toEqual(batches.slice(0, 4));
		}));

test('an alert whose delivery was never proven is not sent again once resolved', () =>
	withItem(async ({ store, change }) => {
		let accept = false;
		const cos = channel(store, () => accept);
		raise(store, 'WRONG MODEL', noon - 10 * minute);
		await cos.run(noon - 9 * minute);
		change(noon, { resolved: 1, answered_at: new Date(noon).toISOString() });
		await cos.run(noon + minute);
		accept = true;
		await cos.run(noon + 2 * minute);
		expect(cos.sent).toEqual([]);
	}));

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
	}));
