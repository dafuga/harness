import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { parseTrackerModelStatus } from '../../../src/utils/agents-providers/parseTrackerModelStatus';
import { withTempDir } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const baseTime = Date.parse('2026-12-05T18:30:00Z');
const signal = new AbortController().signal;

type CheckerRow = {
	id: string;
	priority: string;
	model: string | null;
	explicit_model: string | null;
	auto: string | null;
	status: string;
	notes: string | null;
};

function setupAlertRuntime(root: string, now: () => number) {
	const modelStatusFile = join(root, 'model-status.md');
	writeFileSync(
		modelStatusFile,
		'# Model status\n- HYDROGEN = HIGH FOR EVERYTHING: every new Hydrogen launch, writing or checking, uses `gemini-4-hydrogen:high`.\n'
	);
	const db = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(db, {
		node,
		role: 'hub',
		now,
		ladderConfig: { autolaunch: { modelStatusFile } }
	});
	runtime.store.appendLocal({
		itemId: 'src001item',
		fields: {
			title: 'dafuga/harness #987: fix slot fixtures',
			kind: 'task',
			status: 'in_progress',
			project: 'harness',
			agent: 'harness',
			priority: 'high',
			notes: 'Part of #899. PR: https://github.com/dafuga/harness/pull/987'
		}
	});
	return { db, runtime };
}

function setupFinalReportRuntime(now: () => number) {
	const db = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(db, {
		node,
		role: 'hub',
		now,
		automaticEnabled: () => true,
		hostEffects: { watchdog: { driver: '/bin/true', chiefOfStaff: true } },
		dispatch: {
			policy: {
				timezone: 'Europe/Lisbon',
				chooseHost: () => ({ node, why: 'local' }),
				admit: () => null,
				pickModel: () => ({
					rung: { id: 'haiku', cli: 'claude', model: 'claude-haiku-5-5' },
					kind: 'coding',
					reason: 'fixture'
				}),
				retryModel: () => null
			},
			runner: {
				start: async ({ key }) => ({
					type: 'session',
					session: {
						key,
						id: 'sess-src002',
						tmux: 'auto-src002-r1',
						startedAt: now(),
						state: 'live'
					}
				}),
				observe: async () => undefined
			}
		}
	});
	return { db, runtime };
}

test('parses checker model from model-status.md rules and defaults to gemini-4-hydrogen:high', () => {
	const table = parseTrackerModelStatus(`# Model status
## CLAUDE SUBSCRIPTION = CoS OPUS + HAIKU ONLY
- HYDROGEN = HIGH FOR EVERYTHING (Daniel 18:5x): every new Hydrogen launch, writing or checking, uses \`gemini-4-hydrogen:high\`.
`);
	expect((table as { checker?: string }).checker).toBe('gemini-4-hydrogen:high');
});

test('auto-check creates and queues a checker item on "ready for check" alert with no CoS step', async () =>
	withTempDir('hnt-autocheck-alert-', async (root) => {
		const { db, runtime } = setupAlertRuntime(root, () => baseTime);
		try {
			const res = await runtime.items.handle(
				new Request('http://tracker.invalid/items/src001item/alert', {
					method: 'POST',
					body: JSON.stringify({ text: 'ready for check' })
				})
			);
			expect(res.status).toBe(200);
			const body = (await res.json()) as { checker_id?: string };
			expect(body.checker_id).toBeTruthy();
			const alerts = JSON.parse(runtime.store.getMeta('watchdog_alerts') ?? '{}') as Record<
				string,
				unknown
			>;
			expect(Object.keys(alerts)).toEqual([]);

			const checkers = db
				.prepare(
					"SELECT id, title, priority, model, explicit_model, auto, status, notes FROM items WHERE id <> 'src001item'"
				)
				.all() as CheckerRow[];
			expect(checkers).toHaveLength(1);
			expect(checkers[0]).toMatchObject({
				priority: 'high',
				model: 'gemini-4-hydrogen:high',
				explicit_model: 'gemini-4-hydrogen:high',
				status: 'open'
			});
			expect(checkers[0].auto).toBeTruthy();
			expect(checkers[0].notes).toContain('src001item');
			expect(checkers[0].notes).toContain('https://github.com/dafuga/harness/pull/987');
			expect(checkers[0].notes).toMatch(/strict review|PASS|FAIL/i);

			const second = await runtime.items.handle(
				new Request('http://tracker.invalid/items/src001item/alert', {
					method: 'POST',
					body: JSON.stringify({ text: 'ready for check' })
				})
			);
			expect(second.status).toBe(200);
			expect(db.prepare('SELECT count(*) AS count FROM items').get()).toEqual({ count: 2 });
		} finally {
			db.close();
		}
	}));

test('auto-check creates a checker item when a run ends with a "ready for check" final report', async () => {
	const { db, runtime } = setupFinalReportRuntime(() => baseTime);
	try {
		runtime.store.appendLocal({
			itemId: 'src002item',
			fields: {
				title: 'dafuga/harness #992: build command fix',
				kind: 'task',
				status: 'open',
				project: 'harness',
				priority: 'urgent',
				notes: 'PR https://github.com/dafuga/harness/pull/992',
				auto: 'tok-src002',
				launch_source: 'automatic',
				computer: node,
				launch_target: node
			}
		});
		await runtime.scheduler!.tick(signal);
		const run = db.prepare("SELECT id FROM runs WHERE item_id = 'src002item'").get() as {
			id: number;
		};
		const meta = JSON.parse(
			(
				db.prepare('SELECT v FROM meta WHERE k = ?').get(`harness_dispatch_run:${run.id}`) as {
					v: string;
				}
			).v
		) as { revision: number };
		const recorded = await runtime.dispatch!.record(
			'src002item',
			{ id: run.id, revision: meta.revision },
			{
				type: 'final-report',
				outcome: 'abandoned',
				reason: 'Final report: ready for check on PR #992'
			}
		);
		expect(recorded).toMatchObject({ status: 'recorded' });

		const checkers = db
			.prepare("SELECT id, priority, model, auto, notes FROM items WHERE id <> 'src002item'")
			.all() as Pick<CheckerRow, 'id' | 'priority' | 'model' | 'auto' | 'notes'>[];
		expect(checkers).toHaveLength(1);
		expect(checkers[0].priority).toBe('urgent');
		expect(checkers[0].model).toBe('gemini-4-hydrogen:high');
		expect(checkers[0].auto).toBeTruthy();
		expect(checkers[0].notes).toContain('src002item');
	} finally {
		db.close();
	}
});
