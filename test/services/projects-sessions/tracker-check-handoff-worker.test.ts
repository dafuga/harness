import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';

const COMMIT = 'a'.repeat(40);
const BASE = 'c'.repeat(40);
const TREE = 'b'.repeat(40);

test('worker stamps stale-candidate and reports the execution-context route', () => {
	const repo = gitRepo();
	const home = mkdtempSync(join(tmpdir(), 'wtrfqh-queue-'));
	onTestFinished(() => rmSync(home, { recursive: true, force: true }));
	const candidate = git(repo, ['rev-parse', 'candidate']).trim();
	const base = git(repo, ['rev-parse', 'main']).trim();
	const out = runBunScript<{ result: unknown; notes: string[] }>(
		`
		import { CheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkQueue.ts'))};
		import { workCheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkWorker.ts'))};
		const [repo, home, commit, base] = process.argv.slice(2);
		const queue = new CheckQueue(home);
		const request = { id: crypto.randomUUID(), repo, commit, base, item: 'wtrfqh01', exact: true, priority: 'normal', release: false };
		queue.add(request);
		const notes = [];
		await workCheckQueue(queue, {
			run: async () => { throw new Error('run must not be called for a stale candidate'); },
			note: async (_item, text) => { notes.push(text); },
			signal: new AbortController().signal
		});
		console.log(JSON.stringify({ result: queue.result(request.id), notes }));
		queue.close();
		`,
		[repo, home, candidate, base]
	);
	expect(out.result).toMatchObject({ status: 'blocked', contextKind: 'stale-candidate' });
	expect(out.notes.join(' ')).toContain('Execution context: stale-candidate.');
	expect(out.notes.join(' ')).toContain('harbor-mbp-2');
});

test('reportCompleted forwards contextKind into the item note', () => {
	const repo = gitRepo();
	const home = mkdtempSync(join(tmpdir(), 'wtrfqh-report-'));
	onTestFinished(() => rmSync(home, { recursive: true, force: true }));
	const out = runBunScript<{ notes: string[] }>(
		`
		import { CheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkQueue.ts'))};
		import { reportCompleted } from ${JSON.stringify(resolve('scripts/shared-checks/checkWorker.ts'))};
		const [repo, home, commit, base, tree, requestId] = process.argv.slice(2);
		const queue = new CheckQueue(home);
		const request = { id: requestId, repo, commit, item: 'wtrfqh01', release: false, exact: true, priority: 'normal' };
		queue.add(request);
		queue.finish(new Map([[request.id, {
			status: 'blocked', mode: 'focused', base, tree, batch: [commit], checks: [], elapsedMs: 0,
			detail: 'Cannot establish resource request owner', contextKind: 'process-owner'
		}]]), [request]);
		const notes = [];
		await reportCompleted(queue, { note: async (_item, text) => { notes.push(text); } });
		console.log(JSON.stringify({ notes }));
		queue.close();
		`,
		[repo, home, COMMIT, BASE, TREE, '318950e9-9117-4caf-b2e3-b3847c176839']
	);
	expect(out.notes).toHaveLength(1);
	expect(out.notes[0]).toContain('Execution context: process-owner.');
	expect(out.notes[0]).toContain(
		'submit the exact candidate from a non-sandboxed session on harbor-mbp-2'
	);
});

test('readonly queue submission fails with the execution-context kind attached', () => {
	const home = mkdtempSync(join(tmpdir(), 'wtrfqh-readonly-'));
	onTestFinished(() => rmSync(home, { recursive: true, force: true }));
	const queueHome = join(home, '.local', 'state', 'harness', 'shared-checks');
	mkdirSync(queueHome, { recursive: true });
	writeFileSync(join(queueHome, 'queue.sqlite'), '');
	chmodSync(join(queueHome, 'queue.sqlite'), 0o444);
	const child = spawnSync(
		'bun',
		[resolve('scripts/shared-checks.ts'), '--item', 'wtrfqh01', '--commit', 'HEAD'],
		{ cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, HOME: home } }
	);
	expect(child.status).not.toBe(0);
	expect(`${child.stdout}\n${child.stderr}`).toContain('execution context: readonly-queue');
});

function runBunScript<T>(script: string, args: string[]): T {
	const folder = mkdtempSync(join(tmpdir(), 'wtrfqh-script-'));
	try {
		const file = join(folder, 'script.ts');
		writeFileSync(file, script);
		const out = execFileSync('bun', ['run', file, ...args], { encoding: 'utf8', timeout: 60_000 });
		return JSON.parse(out.trim().split('\n').at(-1)!) as T;
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

function git(repo: string, args: string[]): string {
	const binary = process.platform === 'darwin' ? '/usr/bin/git' : 'git';
	const child = spawnSync(binary, ['-C', repo, ...args], { encoding: 'utf8' });
	if (child.status !== 0) throw new Error(`git ${args[0]} failed: ${child.stderr}`);
	return child.stdout;
}

function gitRepo(): string {
	const repo = mkdtempSync(join(tmpdir(), 'wtrfqh-repo-'));
	onTestFinished(() => rmSync(repo, { recursive: true, force: true }));
	git(repo, ['init', '-q', '-b', 'main']);
	git(repo, ['config', 'user.email', 'check@example.test']);
	git(repo, ['config', 'user.name', 'Check Test']);
	writeFileSync(join(repo, 'file.txt'), 'one\n');
	git(repo, ['add', '.']);
	git(repo, ['commit', '-q', '-m', 'base']);
	git(repo, ['switch', '-qc', 'candidate']);
	writeFileSync(join(repo, 'file.txt'), 'candidate\n');
	git(repo, ['commit', '-q', '-a', '-m', 'candidate']);
	git(repo, ['switch', '-q', 'main']);
	writeFileSync(join(repo, 'file.txt'), 'main advances\n');
	git(repo, ['commit', '-q', '-a', '-m', 'main advances']);
	return repo;
}
