import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, vi } from 'vitest';
import { TrackerAdapterRepository } from '../../src/repositories/projects-sessions/TrackerAdapterRepository';
import { trackerGithubCli } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerGithubCli';
import { sendWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerCosInboxKinds } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosInbox';
import { measureWorkload } from './measureWorkload';
import { withTempDir } from './temporary';
import { adapterFixture, adapterIssue, adapterSourceId } from './trackerAdapterFixture';

const older = {
	created_at: new Date(2000).toISOString(),
	updated_at: new Date(2000).toISOString()
};
const labels = [{ name: 'tracked' }];
const healthy = adapterIssue({ ...older, labels });
const missing = adapterIssue({ ...older, labels, id: 101, number: 18 });
const deleted = adapterIssue({ ...older, labels, id: 102, number: 19 });
const absent = adapterIssue({ ...older, labels, id: 103, number: 20 });
const expected = [18, 19, 20].map(
	(number) =>
		`GitHub issue has a tracked label but no live Tracker item: https://github.com/example/widgets/issues/${number}`
);

export function proveTrackedGithubReconciliation() {
	return measureWorkload(
		'service.projects-sessions-tracker-adapter-poll',
		'tracked-issue-reconciliation',
		() => withTempDir('hnt-reconcile-', runReconciliation)
	);
}

async function runReconciliation(root: string) {
	const { provider, reply } = githubSweepFixture(root);
	const { service, database, store, feed, markTracked } = adapterFixture({ provider });
	try {
		const repository = new TrackerAdapterRepository(database);
		const alerts = () => Object.values(readWatchdogAlerts(store));
		const signal = new AbortController().signal;
		await service.tick(signal);
		store.appendLocal({ itemId: 'fixture-001', fields: { status: 'done' } });
		store.appendLocal({ itemId: 'tombstone', fields: { title: 'Deleted', deleted: 1 } });
		linkFixtureIssue(repository, deleted, 'tombstone');
		linkFixtureIssue(repository, absent, 'no-row');
		const seq = store.maxSeq();
		feed.issues = [];
		feed.now += 60_001;
		writeFileSync(reply, JSON.stringify(trackedPages()));
		await service.poll(adapterSourceId, { dryRun: true });
		expect(alerts()).toEqual([]);
		await service.tick(signal);
		expect(
			alerts().map(({ reason }) => reason),
			'tracked orphans reach the CoS inbox'
		).toEqual(expected);
		expect(alerts().every(({ kind }) => trackerCosInboxKinds.has(kind))).toBe(true);
		const delivered = vi.fn(async () => true);
		const port = { scan: async () => null, nudge: async () => false, send: delivered };
		await sendWatchdogAlerts(store, port, alerts(), signal);
		feed.now += 60_001;
		await service.tick(signal);
		await sendWatchdogAlerts(store, port, alerts(), signal);
		expect(delivered).toHaveBeenCalledOnce();
		expect(alerts()).toHaveLength(3);
		await verifyRecovery({ feed, service, reply, signal }, alerts);
		expect(markTracked).not.toHaveBeenCalled();
		expect(store.maxSeq()).toBe(seq);
	} finally {
		database.close();
	}
}

async function verifyRecovery(
	{
		feed,
		service,
		reply,
		signal
	}: Pick<ReturnType<typeof adapterFixture>, 'feed' | 'service'> & {
		reply: string;
		signal: AbortSignal;
	},
	alerts: () => { reason: string; id: string }[]
) {
	const before = alerts();
	writeFileSync(reply, 'malformed fixture response');
	await expect(service.poll(adapterSourceId)).rejects.toThrow(
		'Tracker GitHub reconciliation failed'
	);
	expect(alerts()).toEqual(before);
	writeFileSync(reply, JSON.stringify([[healthy]]));
	feed.now += 60_001;
	await service.tick(signal);
	expect(alerts()).toEqual([]);
	writeFileSync(reply, JSON.stringify(trackedPages()));
	feed.now += 60_001;
	await service.tick(signal);
	expect(alerts().map(({ reason }) => reason)).toEqual(expected);
	expect(alerts()[0]?.id).not.toBe(before[0]?.id);
}

function trackedPages() {
	return [
		[healthy, missing, { ...missing, id: 104, number: 21, pull_request: {} }],
		[deleted, absent, missing, { ...missing, id: 105, number: 22, state: 'closed' }]
	];
}

function linkFixtureIssue(
	repository: TrackerAdapterRepository,
	issue: typeof healthy,
	itemId: string
) {
	repository.saveLink({
		source_id: adapterSourceId,
		external_id: String(issue.id),
		external_key: String(issue.number),
		item_id: itemId,
		remote_state: 'open',
		events_after: 0,
		owned: 1,
		sync_pending: 0
	});
}

function githubSweepFixture(root: string) {
	const executable = join(root, 'github');
	const configDirectory = join(root, 'account');
	const reply = join(root, 'pages.json');
	mkdirSync(configDirectory, { mode: 0o700 });
	writeFileSync(reply, '[[]]');
	writeFileSync(
		executable,
		`#!${process.execPath}
const argv = process.argv.slice(2);
const expected = ['api', '--hostname', 'github.com', '--method', 'GET', '--paginate', '--slurp',
	'repos/example/widgets/issues?state=open&labels=tracked&per_page=100'];
if (JSON.stringify(argv) !== JSON.stringify(expected)) process.exit(1);
process.stdout.write(require('node:fs').readFileSync(${JSON.stringify(reply)}));
`,
		{ mode: 0o700 }
	);
	return { reply, provider: trackerGithubCli({ executable, configDirectory }) };
}
