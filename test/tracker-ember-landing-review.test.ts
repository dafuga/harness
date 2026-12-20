import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test } from 'vitest';
import { ensureTrackerRunSchema } from '../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { trackerLandingAuthority } from '../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue';
import { TrackerPersistenceService } from '../src/services/projects-sessions/TrackerPersistenceService';

test('a separate landing item needs a completed Sol review on the exact candidate', () => {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const store = new TrackerPersistenceService(db, 'hub');
	ensureTrackerRunSchema(db);
	const repo = 'fixture/project',
		pr = 12,
		head = 'a'.repeat(40),
		base = 'b'.repeat(40);
	const req = { repo, pr, head, base, ticket: randomUUID(), id: 'landing' };
	store.appendLocal({ itemId: 'landing', fields: { title: 'Merge PR #12', status: 'open' } });
	store.appendLocal({
		itemId: 'ember',
		fields: {
			title: 'project#11: Update README',
			status: 'in_progress',
			'note+': 'Ember pull request: https://github.com/fixture/project/pull/12'
		}
	});
	const run = db.prepare(`INSERT INTO runs
		(item_id, rung, cli, model, effort, state, outcome, queued_at, started_at, ended_at)
		VALUES (?, 'fixture', ?, ?, ?, 'finished', 'done', 100, 100, 200)`);
	run.run('ember', 'muse', 'muse-ember-1.1', 'max');
	const port = trackerLandingAuthority(store);
	expect(port({ ...req, action: 'wait' }, 'hub').allowed).toBe(true);
	const authorize = () => port({ ...req, action: 'authorize' }, 'hub');
	expect(authorize()).toMatchObject({ allowed: false, reason: expect.stringContaining(head) });

	store.appendLocal({
		itemId: 'review',
		fields: { title: `Sol review for ${repo}#${pr} at ${base}`, status: 'done' }
	});
	run.run('review', 'codex', 'gpt-6.2-sol', 'medium');
	expect(authorize().allowed).toBe(false);

	store.appendLocal({
		itemId: 'fresh-review',
		fields: { title: `Sol review for ${repo}#${pr} at ${head}`, status: 'done' }
	});
	run.run('fresh-review', 'gemini', 'antigravity-claude-sonnet-5-5', 'medium');
	expect(authorize().allowed).toBe(false);
	run.run('fresh-review', 'codex', 'gpt-6.2-sol', 'medium');
	expect(authorize()).toMatchObject({ allowed: true });

	const plan = db
		.prepare(
			`EXPLAIN QUERY PLAN SELECT DISTINCT item_id FROM item_notes
			 WHERE instr(lower(text), 'ember pull request: https://github.com/') = 1
			   AND text = ? COLLATE NOCASE`
		)
		.all(`Ember pull request: https://github.com/${repo}/pull/${pr}`)
		.map(({ detail }) => String(detail));
	expect(plan).toEqual([expect.stringMatching(/COVERING INDEX item_notes_ember_pr/)]);
});
