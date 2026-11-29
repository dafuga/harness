import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect } from 'vitest';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { sendWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { recordWatchdogAlert } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import type { TrackerWatchdogPort } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort.types';
import { watchCosDelivery } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosDelivery';
import type { TrackerWatchdogAlert } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog.types';

export const minute = 60_000;
export const hour = 60 * minute;
/** Noon in Lisbon, inside the 08:00 to 22:00 send window. */
export const noon = Date.UTC(2026, 10, 26, 12);

export function alert(kind: string, at: number): TrackerWatchdogAlert {
	return {
		id: `fixture:worker0001:${kind}:${at}`,
		item_id: 'worker0001',
		host: 'fixture-hub',
		kind,
		reason: `Synthetic ${kind} alert.`,
		identity: `${kind}:${at}`,
		at
	};
}

/** Nov 27 primary Mac queue, in recorded order. Item IDs and message text are replaced. */
export function recordedDependencyQueue(): TrackerWatchdogAlert[] {
	const lengths = [259, 204, 261, 222, 252, 244, 592, 325];
	const times = [1311, 3632, 6040, 6673, 9927, 13050, 15454, 15699];
	return lengths.map((length, index) => {
		const at = 1795783170000 + times[index];
		const item_id = `recorded0${index}`;
		const reason = 'CoS: credential/access dependency. '.padEnd(length, 'x');
		return {
			...alert('cos-message', at),
			id: `primary:${item_id}:cos-message:${at}`,
			item_id,
			reason,
			identity: reason
		};
	});
}

export async function cosDeliveryFixture(
	prove: (ports: {
		store: TrackerPersistenceService;
		items: TrackerItemReadRepository;
	}) => void | Promise<void>,
	node = 'fixture-hub',
	now = () => noon
) {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, node, { now });
	const items = new TrackerItemReadRepository(database);
	try {
		await prove({ store, items });
	} finally {
		database.close();
	}
}

export function round(
	store: TrackerPersistenceService,
	pending: readonly TrackerWatchdogAlert[],
	now: number
) {
	watchCosDelivery(store, pending, now);
}

/** The open decisions Daniel's apps list under "needs you". */
export function alarmAsks(items: TrackerItemReadRepository, now: number) {
	return items.digest(now).daniel_decisions;
}

/** A pane driver that fails every request, as a host with no working tmux would. */
export function brokenDriver(root: string) {
	const executable = join(root, 'broken-driver');
	writeFileSync(executable, `#!${process.execPath}\nprocess.exit(1);\n`, { mode: 0o700 });
	return executable;
}

export function writeAcceptedPrompts(
	root: string,
	rows: { line: string; reference: string }[],
	timestamp: string
) {
	const heading = 'Tracker watchdog alerts for Chief of Staff. Review these items. ';
	const legacy = rows
		.slice(0, 4)
		.map(({ line }) => line)
		.join(' | ');
	const queued = rows.slice(4);
	const refs = queued.map(({ reference }) => reference).join(',');
	const directory = join(root, '-fixture-cos');
	mkdirSync(directory);
	const file = join(directory, '11111111-1111-4111-a111-111111111111.jsonl');
	const flag = 'NEW FLAG TRIAGE (automated, flag-triage.py, not typed by Daniel): fixture';
	const prompts = [
		{
			type: 'user',
			timestamp,
			message: {
				role: 'user',
				content: `<pasted_content id="recorded">\n${heading}${legacy}\n</pasted_content>${flag}`
			}
		},
		{
			type: 'queue-operation',
			operation: 'enqueue',
			timestamp,
			content: `${heading}Watchdog receipts: ${refs} || ${queued.map(({ line }) => line).join(' | ')}`
		}
	];
	writeFileSync(file, prompts.map((prompt) => JSON.stringify(prompt)).join('\n') + '\n');
}

export function readCosPrompts(root: string): string[] {
	return readFileSync(join(root, 'commands'), 'utf8')
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line).text)
		.filter((text): text is string => typeof text === 'string');
}

export function composerAlertQueue() {
	return recordedDependencyQueue()
		.slice(0, 3)
		.map((alert, index) => ({
			...alert,
			kind: 'alert',
			item_id: `alert${index}0000`,
			reason: [
				'FYI the fixture finished. '.repeat(16),
				'Need your call on the fixture gate, please choose A for today or B for tomorrow. '.repeat(
					6
				),
				'Please decide on the fixture handoff. '.repeat(9)
			][index],
			slots: 'Busy slots. '.repeat(140)
		}));
}

export async function confirmDraftRechecked(
	store: TrackerPersistenceService,
	driver: TrackerWatchdogPort,
	root: string,
	at: number
) {
	const reason = 'CoS: confirm primary readback for the 0.1.5 tarball.';
	const queued = {
		...recordedDependencyQueue()[0],
		id: 'readback',
		item_id: '584ex6',
		at,
		reason,
		identity: reason
	};
	const pane = () => JSON.parse(readFileSync(join(root, 'state'), 'utf8'));
	const entered = pane().enters;
	const signal = AbortSignal.timeout(6000);
	await sendWatchdogAlerts(store, driver, () => (pane().draft ? [] : [queued]), signal);
	expect(readCosPrompts(root).at(-1)).toContain(reason);
	expect(pane(), '584ex6 became stale during paste, before Enter').toMatchObject({
		draft: '',
		enters: entered
	});
}

export async function confirmRepeatedAlertKeepsAge(
	store: TrackerPersistenceService,
	itemId: string
) {
	const raisedAt = noon - 130 * minute;
	let now = raisedAt;
	const api = new TrackerLocalApiService(store, new TrackerItemReadRepository(store.database), {
		now: () => now
	});
	const text = 'Monitor still waiting for primary readback.';
	const alert = () =>
		api.handle(
			new Request(`http://tracker.local/items/${itemId}/alert`, {
				method: 'POST',
				body: JSON.stringify({ text })
			})
		);
	expect((await alert()).status).toBe(200);
	now = noon;
	expect((await alert()).status).toBe(200);
	const stored = Object.values(readWatchdogAlerts(store)).find(({ reason }) => reason === text);
	expect(stored?.at, 'retries cannot renew an expired CoS alert').toBe(raisedAt);
}

export function replayCosAlert(
	store: TrackerPersistenceService,
	{ itemId, kind = 'alert', reason }: { itemId: string; kind?: string; reason: string },
	at: number
) {
	recordWatchdogAlert(store, { itemId, kind, reason, identity: reason }, at);
}
