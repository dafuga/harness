import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

const modules = {
	guard: resolve('scripts/shared-checks/checkHeadGuard.ts'),
	priority: resolve('scripts/shared-checks/checkPriority.ts'),
	alert: resolve('scripts/shared-checks/checkProgressAlert.ts'),
	queue: resolve('scripts/shared-checks/checkQueue.ts')
};

function runGuardScript(body: string) {
	const home = mkdtempSync(join(tmpdir(), 'harness-head-guard-'));
	try {
		const script = [
			`import { Database } from 'bun:sqlite';`,
			`import { join } from 'node:path';`,
			`import { maxHeadFailures, startHeadAttempt, finishHeadAttempt } from ${JSON.stringify(modules.guard)};`,
			`import { rebalanceCheckPriorities } from ${JSON.stringify(modules.priority)};`,
			`import { markChecking } from ${JSON.stringify(modules.alert)};`,
			`import { CheckQueue } from ${JSON.stringify(modules.queue)};`,
			`const home = process.argv[1];`,
			`const queue = new CheckQueue(home);`,
			`const db = new Database(join(home, 'queue.sqlite'));`,
			`const req = (id, priority = 'normal', item = id) => ({ id, repo: '/repo', commit: id.repeat(40).slice(0, 40), item, priority, release: false });`,
			`try {`,
			body,
			`} finally { db.close(); queue.close(); }`
		].join('\n');
		return JSON.parse(
			execFileSync('bun', ['-e', script, home], { encoding: 'utf8', timeout: 30_000 })
		);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
}

test('moves a request to the back with one alert after two incomplete attempts', () => {
	const out = runGuardScript(`
		queue.add(req('a', 'urgent', 'item-a'));
		queue.add(req('b', 'normal', 'item-b'));
		const alerts = [];
		const done1 = markChecking(home, [{ id: 'a' }], (_e, msg) => alerts.push(msg));
		done1();
		const after1 = { alerts: alerts.length, order: queue.pending().map((r) => r.id) };
		const done2 = markChecking(home, [{ id: 'a' }], (_e, msg) => alerts.push(msg));
		done2();
		rebalanceCheckPriorities(db);
		const after2 = { alerts: [...alerts], pending: queue.pending() };
		const done3 = markChecking(home, [{ id: 'a' }], (_e, msg) => alerts.push(msg));
		done3();
		console.log(JSON.stringify({ after1, after2, after3Alerts: alerts.length }));
	`);
	expect(out.after1).toEqual({ alerts: 0, order: ['a', 'b'] });
	expect(out.after2.alerts).toHaveLength(1);
	expect(out.after2.alerts[0]).toContain('failed or stalled 2 times');
	expect(out.after2.alerts[0]).toContain('item-a');
	expect(out.after2.pending.map((r: { id: string }) => r.id)).toEqual(['b', 'a']);
	expect(out.after2.pending[1]).toMatchObject({ id: 'a', priority: 'low', explicitPriority: true });
	expect(out.after3Alerts).toBe(1);
});

test('counts crashed (still in-flight) attempts and ignores cancelled or passed results', () => {
	const out = runGuardScript(`
		queue.add(req('crash', 'urgent'));
		queue.add(req('ok', 'normal'));
		queue.add(req('cancel', 'normal'));
		const d1 = startHeadAttempt(db, ['crash'], 10);
		const d2 = startHeadAttempt(db, ['crash'], 20);
		const d3 = startHeadAttempt(db, ['crash'], 30);
		queue.finish(
			new Map([
				['ok', { status: 'passed', checks: [], batch: [], elapsedMs: 1 }],
				['cancel', { status: 'cancelled', checks: [], batch: [], elapsedMs: 0 }]
			]),
			[req('ok'), req('cancel')]
		);
		const dOk = finishHeadAttempt(db, ['ok', 'cancel'], 40);
		const rows = db.query("SELECT id, failures FROM request_attempts WHERE id IN ('ok', 'cancel') ORDER BY id").all();
		console.log(JSON.stringify({ maxHeadFailures, d1, d2, d3, lastId: queue.pending().at(-1)?.id, dOk, rows }));
	`);
	expect(out.d1).toEqual([]);
	expect(out.d2).toEqual([]);
	expect(out.d3).toEqual([{ id: 'crash', item: 'crash', failures: out.maxHeadFailures }]);
	expect(out.lastId).toBe('crash');
	expect(out.dOk).toEqual([]);
	expect(out.rows).toEqual([
		{ id: 'cancel', failures: 0 },
		{ id: 'ok', failures: 0 }
	]);
});
