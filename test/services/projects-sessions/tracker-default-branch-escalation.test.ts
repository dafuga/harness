import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRecurringRepository } from '../../../src/repositories/projects-sessions/TrackerRecurringRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	escalateDefaultBranchCheckFailure,
	readDefaultBranchEscalations,
	recheckDefaultBranchResumes,
	recordDefaultBranchFixProof
} from '../../../src/services/projects-sessions/tracker-local-api-service/trackerDefaultBranchFailure';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';

const smokeCheck = 'packages/desktop/tests/e2e/project-overview-native.spec.ts';
const brokenBase = '21d3ef0d3d000000000000000000000000000000';
const fixedBase = '8c9439e20b000000000000000000000000000000';
const request641 = 'e5e04e80-26df-4533-9e74-2a1e5ec058df';

let database: DatabaseSync;
let store: TrackerPersistenceService;
let items: TrackerItemReadRepository;
let runs: TrackerRunReadRepository;
let api: TrackerLocalApiService;
let now: number;

beforeEach(() => {
	now = Date.UTC(2026, 11, 19, 10, 49, 40);
	database = new DatabaseSync(':memory:');
	store = new TrackerPersistenceService(database, 'daniel-primary-mbp', {
		now: () => now,
		chiefReview: 'local'
	});
	new TrackerDispatchRepository(store);
	items = new TrackerItemReadRepository(database);
	runs = new TrackerRunReadRepository(database, store.node);
	const recurring = new TrackerRecurringRepository(store);
	api = new TrackerLocalApiService(store, items, {
		now: () => now,
		planLaunch: (fields) => fields,
		runs,
		recurring: { role: 'hub', history: (id, limit) => recurring.history(id, limit) }
	});
});

afterEach(() => database.close());

function req(path: string, method = 'GET', payload?: object) {
	return api.handle(
		new Request(`http://127.0.0.1:7700${path}`, {
			method,
			headers: { 'x-tracker-as': 'shared-checks', 'content-type': 'application/json' },
			body: payload ? JSON.stringify(payload) : undefined
		})
	);
}

function deps() {
	return { store, items, runs, now: () => now };
}

async function assertInitialEscalation(itemId: string) {
	const escalateRes = await req('/default-branch-failures/escalate', 'POST', {
		repo: 'dafuga/harness',
		checkId: smokeCheck,
		base: brokenBase,
		requestId: request641,
		itemId,
		pr: 2261,
		owner: 'Chief of Staff',
		log: '/tmp/smoke-fail.log',
		confirmedAt: now
	});
	expect(escalateRes.status).toBe(200);
	const first = await escalateRes.json();
	expect(first).toMatchObject({ deduped: false, alerted: true });
	const blocker = items.get(first.blockerId);
	expect(blocker).toMatchObject({ owner: 'Chief of Staff' });
	expect(blocker.title).toContain('project-overview-native');
	expect(
		blocker.notes_log.some((e) => e.text.includes(smokeCheck) && e.text.includes(brokenBase))
	).toBe(true);
	const [alert] = Object.values(readWatchdogAlerts(store));
	expect(alert.kind).toBe('cos-message');
	const expected = [smokeCheck, brokenBase, '#2261', 'Chief of Staff', first.blockerId.slice(0, 6)];
	for (const token of expected) expect(alert.reason).toContain(token);
	return first.blockerId as string;
}

async function assertUnrelatedProgressAndDedupe(
	item641Id: string,
	secondPrId: string,
	blockerId: string
) {
	now = Date.UTC(2026, 11, 19, 11, 5, 0);
	const unrelated = await (
		await req('/default-branch-failures/proof', 'POST', {
			repo: 'dafuga/harness',
			base: brokenBase,
			requestId: 'req-unrelated-1',
			checks: [
				{ id: 'check:feature-status', source: 'executed' },
				{ id: smokeCheck, source: 'shared-cache' }
			]
		})
	).json();
	expect(unrelated).toEqual({ resolvedKeys: [], evaluations: [] });
	expect(Object.values(readDefaultBranchEscalations({ store }))[0].status).toBe('open');
	expect(Object.values(readWatchdogAlerts(store))).toHaveLength(1);
	now = Date.UTC(2026, 11, 19, 11, 14, 9);
	await req(`/items/${item641Id}/block`, 'POST', { reason: `waiting on ${blockerId.slice(0, 6)}` });
	const common = { repo: 'dafuga/harness', checkId: smokeCheck, base: brokenBase };
	const repeat = escalateDefaultBranchCheckFailure(deps(), {
		...common,
		requestId: 'req-r',
		itemId: item641Id,
		pr: 2261
	});
	const secondHit = escalateDefaultBranchCheckFailure(deps(), {
		...common,
		requestId: 'req-p',
		itemId: secondPrId,
		pr: 2268
	});
	expect(repeat).toMatchObject({ deduped: true, alerted: false, blockerId });
	expect(secondHit).toMatchObject({ deduped: true, blockerId });
	expect(Object.values(readWatchdogAlerts(store))).toHaveLength(1);
}

test('replays retro 9550c3e55f timeline: immediate CoS alert, one deduped blocker across unrelated/cached progress, and resume-once on fix proof', async () => {
	const item641 = await (await req('/items', 'POST', { title: 'Land PR #2261' })).json();
	const secondPr = await (await req('/items', 'POST', { title: 'Land PR #2268' })).json();

	const blockerId = await assertInitialEscalation(item641.id);
	await assertUnrelatedProgressAndDedupe(item641.id, secondPr.id, blockerId);

	now = Date.UTC(2026, 11, 19, 11, 20, 0);
	const fixed = await (
		await req('/default-branch-failures/proof', 'POST', {
			repo: 'dafuga/harness',
			base: fixedBase,
			requestId: 'req-fixed-main',
			checks: [{ id: smokeCheck, source: 'executed' }]
		})
	).json();
	expect(fixed.resolvedKeys).toHaveLength(1);
	expect(fixed.evaluations).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ itemId: item641.id, status: 'surfaced' }),
			expect.objectContaining({ itemId: secondPr.id, status: 'surfaced' })
		])
	);
	const resumeAlerts = Object.values(readWatchdogAlerts(store));
	expect(resumeAlerts).toHaveLength(2);
	expect(resumeAlerts.every((alert) => alert.reason.includes('Eligible to resume'))).toBe(true);

	now = Date.UTC(2026, 11, 19, 11, 21, 0);
	const again = recordDefaultBranchFixProof(deps(), {
		repo: 'dafuga/harness',
		base: fixedBase,
		requestId: 'req-fixed-main-2',
		checks: [{ id: smokeCheck, source: 'executed' }]
	});
	expect(again.evaluations.every((entry) => entry.status === 'already-surfaced')).toBe(true);
	expect(Object.values(readWatchdogAlerts(store))).toHaveLength(2);
});

test('resume eligibility honors holds, approvals, and active runs, then surfaces once when cleared', async () => {
	const [heldStop, heldApproval, heldParked, heldActiveRun] = await Promise.all(
		['Held by STOP', 'Needs Daniel approval', 'Parked item', 'Has active run'].map((title) =>
			req('/items', 'POST', { title }).then((res) => res.json())
		)
	);
	await req(`/items/${heldStop.id}/block`, 'POST', { reason: 'va489z STOP active' });
	store.appendLocal({ itemId: heldApproval.id, fields: { needs_daniel: 1, question: 'Approve?' } });
	store.appendLocal({
		itemId: heldParked.id,
		fields: { parked_until: new Date(now + 3_600_000).toISOString() }
	});
	const runSql =
		"INSERT INTO runs (id, item_id, rung, cli, model, state, queued_at) VALUES (641, ?, 'gemini-4-neon', 'gemini', 'gemini-4-neon:medium', 'running', ?)";
	database.prepare(runSql).run(heldActiveRun.id, now);
	for (const item of [heldStop, heldApproval, heldParked, heldActiveRun]) {
		escalateDefaultBranchCheckFailure(deps(), {
			repo: 'dafuga/harness',
			checkId: smokeCheck,
			base: brokenBase,
			requestId: `req-${item.id}`,
			itemId: item.id
		});
	}
	now += 60_000;
	const proof = recordDefaultBranchFixProof(deps(), {
		repo: 'dafuga/harness',
		base: fixedBase,
		requestId: 'req-fix',
		checks: [{ id: smokeCheck, source: 'executed' }]
	});
	const byId = new Map(proof.evaluations.map((entry) => [entry.itemId, entry]));
	expect(byId.get(heldStop.id)?.status).toBe('held');
	expect(byId.get(heldApproval.id)?.reason).toMatch(/approval|review/i);
	expect(byId.get(heldParked.id)?.status).toBe('held');
	expect(byId.get(heldActiveRun.id)?.reason).toContain('active run');
	expect(Object.values(readWatchdogAlerts(store))).toHaveLength(0);

	database.prepare("UPDATE runs SET state = 'finished' WHERE item_id = ?").run(heldActiveRun.id);
	now += 60_000;
	const surfaced = recheckDefaultBranchResumes(deps()).find((e) => e.itemId === heldActiveRun.id);
	expect(surfaced?.status).toBe('surfaced');
	expect(Object.values(readWatchdogAlerts(store))).toHaveLength(1);
	expect(
		recheckDefaultBranchResumes(deps()).find((e) => e.itemId === heldActiveRun.id)
	).toBeUndefined();
});
