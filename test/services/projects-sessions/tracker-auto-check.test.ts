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

test('parses checker model from model-status.md rules and defaults to gemini-4-hydrogen:high', () => {
	const table = parseTrackerModelStatus(`# Model status
## CLAUDE SUBSCRIPTION = CoS OPUS + HAIKU ONLY
- HYDROGEN = HIGH FOR EVERYTHING (Daniel 18:5x): every new Hydrogen launch, writing or checking, uses \`gemini-4-hydrogen:high\`.
`);
	expect((table as { checker?: string }).checker).toBe('gemini-4-hydrogen:high');
});

test('auto-check creates and queues a checker item on "ready for check" alert with no CoS step', async () =>
	withTempDir('hnt-autocheck-alert-', async (root) => {
		let clock = baseTime;
		const modelStatusFile = join(root, 'model-status.md');
		writeFileSync(
			modelStatusFile,
			`# Model status
- HYDROGEN = HIGH FOR EVERYTHING: every new Hydrogen launch, writing or checking, uses \`gemini-4-hydrogen:high\`.
`
		);
		const db = new DatabaseSync(':memory:');
		const runtime = new TrackerNativeRuntimeService(db, {
			node,
			role: 'hub',
			now: () => clock,
			ladderConfig: { autolaunch: { modelStatusFile } }
		});

		try {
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

			const response = await runtime.items.handle(
				new Request('http://tracker.invalid/items/src001item/alert', {
					method: 'POST',
					body: JSON.stringify({ text: 'ready for check' })
				})
			);
			expect(response.status).toBe(200);
			const body = (await response.json()) as { kind?: string; checker_id?: string };
			expect(body.checker_id).toBeTruthy();

			// No CoS alert should be queued for "ready for check"
			const alerts = JSON.parse(runtime.store.getMeta('watchdog_alerts') ?? '{}') as Record<
				string,
				unknown
			>;
			expect(Object.keys(alerts)).toEqual([]);

			const allItems = runtime.store.database
				.prepare('SELECT id, title, priority, model, explicit_model, auto, status, notes FROM items')
				.all() as Array<{
				id: string;
				title: string;
				priority: string;
				model: string | null;
				explicit_model: string | null;
				auto: string | null;
				status: string;
				notes: string | null;
			}>;
			const checker = allItems.find((item) => item.id !== 'src001item');
			expect(checker).toBeDefined();
			expect(checker!.priority).toBe('high');
			expect(checker!.model).toBe('gemini-4-hydrogen:high');
			expect(checker!.explicit_model).toBe('gemini-4-hydrogen:high');
			expect(checker!.auto).toBeTruthy();
			expect(checker!.status).toBe('open');
			expect(checker!.notes).toContain('src001item');
			expect(checker!.notes).toContain('https://github.com/dafuga/harness/pull/987');
			expect(checker!.notes).toMatch(/strict review|PASS|FAIL/i);

			// Repeating "ready for check" is idempotent
			const second = await runtime.items.handle(
				new Request('http://tracker.invalid/items/src001item/alert', {
					method: 'POST',
					body: JSON.stringify({ text: 'ready for check' })
				})
			);
			expect(second.status).toBe(200);
			expect(
				runtime.store.database.prepare('SELECT count(*) AS count FROM items').get()
			).toEqual({ count: 2 });
		} finally {
			db.close();
		}
	}));

test('auto-check creates a checker item when a run ends with a "ready for check" final report', async () => {
	let clock = baseTime;
	const db = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(db, {
		node,
		role: 'hub',
		now: () => clock,
		automaticEnabled: () => true,
		hostEffects: {
			watchdog: { driver: '/bin/true', chiefOfStaff: true }
		},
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
						startedAt: clock,
						state: 'live'
					}
				}),
				observe: async () => undefined
			}
		}
	});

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
		const run = db
			.prepare("SELECT id, revision, item_id, auto_token, attempt, node FROM runs WHERE item_id = 'src002item'")
			.get() as { id: number; revision: number; item_id: string; auto_token: string; attempt: number; node: string };
		expect(run).toBeDefined();

		const snapshot = runtime.dispatch ? undefined : null;
		void snapshot;
		await runtime.dispatch!.record('src002item', { id: run.id, revision: 1 }, {
			type: 'final-report',
			outcome: 'abandoned',
			reason: 'Final report: ready for check on PR #992'
		});

		const checkers = db
			.prepare("SELECT id, priority, model, auto, notes FROM items WHERE id <> 'src002item'")
			.all() as Array<{
			id: string;
			priority: string;
			model: string | null;
			auto: string | null;
			notes: string | null;
		}>;
		expect(checkers).toHaveLength(1);
		expect(checkers[0].priority).toBe('urgent');
		expect(checkers[0].model).toBe('gemini-4-hydrogen:high');
		expect(checkers[0].auto).toBeTruthy();
		expect(checkers[0].notes).toContain('src002item');
	} finally {
		db.close();
	}
});
