import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { recheckSharedCheckDependencies } from '../../../src/services/projects-sessions/tracker-supervisor-service/sharedCheckDependencyRecheck';
import {
	recordSharedCheckDependencyBlock,
	resolveSharedCheckDependencyLeaf
} from '../../../src/services/projects-sessions/tracker-supervisor-service/sharedCheckDependencyStore';
import { measureWorkload } from '../../support/measureWorkload';
import { primary } from '../../support/trackerDispatcherFixture';
import {
	anc54v,
	createRecheckPort,
	freshMainSha,
	insertLiveRun,
	markAnc54vUpstreamDone,
	mergeSha,
	n1c8y9,
	prHead,
	proveSupervisorSharedCheckRecheck,
	seedAnc54vChain,
	setPendingChiefReview,
	sharedCheckNow as now,
	t23q83
} from '../../support/trackerSharedCheckFixture';
import { expect } from '../../verificationExpect';

let database: DatabaseSync;
let store: TrackerPersistenceService;
let items: TrackerItemReadRepository;

beforeEach(() => {
	database = new DatabaseSync(':memory:');
	store = new TrackerPersistenceService(database, primary, { now });
	ensureTrackerRunSchema(database);
	items = new TrackerItemReadRepository(database, now);
});

afterEach(() => database.close());

test('requires a tracked owner and valid PR/upstream when recording a dependency block', () => {
	const base = { itemId: anc54v, repo: 'dafuga/harness', upstreamItemId: t23q83 };
	expect(() => recordSharedCheckDependencyBlock(store, { ...base, owner: '  ', pr: 2273 })).toThrow(
		'tracked owner'
	);
	expect(() =>
		recordSharedCheckDependencyBlock(store, { ...base, owner: 'Chief of Staff', pr: 0 })
	).toThrow('valid repo and PR');
});

test('still-open: keeps anc54v blocked and surfaces leaf n1c8y9 to CoS while upstream is open', async () => {
	const record = seedAnc54vChain(store);
	expect(record.owner).toBe('Chief of Staff');
	const resolved = resolveSharedCheckDependencyLeaf(database, anc54v);
	expect(resolved.chain.map((node) => node.itemId)).toEqual([anc54v, t23q83, n1c8y9]);
	expect(resolved.openLeaf?.itemId).toBe(n1c8y9);

	const port = createRecheckPort({
		inspectUpstreamPull: vi.fn(async () => ({ state: 'OPEN' as const }))
	});
	const outcomes = await recheckSharedCheckDependencies(store, port, { now });
	expect(outcomes[0]).toMatchObject({ itemId: anc54v, action: 'still-open', leafItemId: n1c8y9 });
	expect(port.recheckFreshMain).not.toHaveBeenCalled();
	expect(items.get(anc54v).status).toBe('blocked');

	const alerts = Object.values(readWatchdogAlerts(store)).filter(
		(alert) => alert.kind === 'shared-check-dependency'
	);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('anc54v/#2273 -> t23q83/#2261 -> n1c8y9');
	expect(alerts[0].reason).toContain('leaf blocker is n1c8y9');

	markAnc54vUpstreamDone(store);
	const stillOpenPr = await recheckSharedCheckDependencies(store, port, { now });
	expect(stillOpenPr[0].action).toBe('still-open');
	expect(port.recheckFreshMain).not.toHaveBeenCalled();
});

test('merged: verifies merge, rechecks fresh main, and resumes existing PR candidate #2273', async () => {
	seedAnc54vChain(store);
	markAnc54vUpstreamDone(store);
	const port = createRecheckPort();

	const outcomes = await recheckSharedCheckDependencies(store, port, { now });
	expect(outcomes[0]).toMatchObject({ itemId: anc54v, action: 'resumed', mainSha: freshMainSha });
	expect(port.recheckFreshMain).toHaveBeenCalledWith(
		expect.objectContaining({
			itemId: anc54v,
			owner: 'Chief of Staff',
			pr: 2273,
			head: prHead,
			mainSha: freshMainSha,
			upstreamPr: 2261,
			mergeCommitOid: mergeSha
		}),
		undefined
	);

	const resumed = items.get(anc54v);
	expect(resumed.status).toBe('in_progress');
	expect(resumed.blocked_reason).toBeNull();
	expect(resumed.auto).toBeTruthy();
	expect(resumed.notes_log.at(-1)?.text).toContain('PR #2273');
});

test('merged with failing fresh main recheck: keeps dependent blocked and alerts once per main SHA', async () => {
	seedAnc54vChain(store);
	markAnc54vUpstreamDone(store);
	const port = createRecheckPort({
		recheckFreshMain: vi.fn(async ({ mainSha }) => ({
			ok: false,
			mainSha,
			reason: 'desktop smoke still failing on main'
		}))
	});

	const first = await recheckSharedCheckDependencies(store, port, { now });
	expect(first[0].action).toBe('recheck-failed');
	expect(items.get(anc54v).status).toBe('blocked');

	const second = await recheckSharedCheckDependencies(store, port, { now });
	expect(second[0].action).toBe('recheck-failed');
	expect(port.recheckFreshMain).toHaveBeenCalledTimes(1);
});

test('simultaneous wakeup: deduplicates concurrent wakeups so fresh main and launch run once', async () => {
	seedAnc54vChain(store);
	markAnc54vUpstreamDone(store);
	const gate = Promise.withResolvers<void>();
	const recheckFreshMain = vi.fn(async ({ mainSha }: { mainSha: string }) => {
		await gate.promise;
		return { ok: true, mainSha };
	});
	const port = createRecheckPort({ recheckFreshMain });

	const firstRun = recheckSharedCheckDependencies(store, port, { now });
	const secondRun = recheckSharedCheckDependencies(store, port, { now });
	gate.resolve();
	const [first, second] = await Promise.all([firstRun, secondRun]);

	expect(recheckFreshMain).toHaveBeenCalledTimes(1);
	expect([first[0].action, second[0].action].sort()).toEqual(['deduplicated', 'resumed']);
	const token = items.get(anc54v).auto;
	expect(token).toBeTruthy();
	expect(await recheckSharedCheckDependencies(store, port, { now })).toEqual([]);
	expect(items.get(anc54v).auto).toBe(token);
});

test('held: does not resume when a live run or operator hold applies', async () => {
	seedAnc54vChain(store);
	markAnc54vUpstreamDone(store);
	insertLiveRun(database, anc54v, 9001);
	const liveOutcome = await recheckSharedCheckDependencies(store, createRecheckPort(), { now });
	expect(liveOutcome[0]).toMatchObject({ action: 'held' });
	expect(liveOutcome[0].reason).toContain('live run #9001');

	database.prepare('DELETE FROM runs WHERE id = 9001').run();
	store.appendLocal({ itemId: anc54v, fields: { schedule_never: 1 } });
	const opOutcome = await recheckSharedCheckDependencies(
		store,
		createRecheckPort({
			readMainHead: vi.fn(async () => '52066cfd5ac00000000000000000000000000003')
		}),
		{ now }
	);
	expect(opOutcome[0].reason).toContain('operator hold');

	store.appendLocal({ itemId: anc54v, fields: { schedule_never: 0 } });
	const pausedOutcome = await recheckSharedCheckDependencies(
		store,
		createRecheckPort({
			readMainHead: vi.fn(async () => '52066cfd5ac00000000000000000000000000004'),
			isAutoLaunchPaused: () => true
		}),
		{ now }
	);
	expect(pausedOutcome[0].reason).toContain('automatic launch paused');
	expect(items.get(anc54v).status).toBe('blocked');
});

test('held: does not resume when a Daniel or CoS approval gate applies', async () => {
	seedAnc54vChain(store);
	markAnc54vUpstreamDone(store);
	store.appendLocal({
		itemId: anc54v,
		fields: { needs_daniel: 1, resolved: 0, question: 'Approve release?' }
	});
	const danielOutcome = await recheckSharedCheckDependencies(store, createRecheckPort(), { now });
	expect(danielOutcome[0]).toMatchObject({ action: 'held' });
	expect(danielOutcome[0].reason).toContain('waiting on Daniel');

	store.appendLocal({ itemId: anc54v, fields: { needs_daniel: 0, resolved: 1 } });
	setPendingChiefReview(database, anc54v);
	const reviewOutcome = await recheckSharedCheckDependencies(
		store,
		createRecheckPort({
			readMainHead: vi.fn(async () => '52066cfd5ac00000000000000000000000000006')
		}),
		{ now }
	);
	expect(reviewOutcome[0].reason).toContain('Chief of Staff review');
	expect(items.get(anc54v).status).toBe('blocked');
});

test('hub supervisor rechecks blocked PRs and launches the resumed candidate once', () =>
	measureWorkload(
		'service.projects-sessions-tracker-supervisor',
		'shared-check-recheck',
		proveSupervisorSharedCheckRecheck
	));
