import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir } from './support/temporary';

const mod = (name: string) => JSON.stringify(resolve(`scripts/shared-checks/${name}.ts`));

async function runBun(script: string) {
	return withTempDir('shared-check-dbf-', (folder) => {
		const out = execFileSync('bun', ['-e', script, folder], {
			encoding: 'utf8',
			timeout: 30_000
		});
		return JSON.parse(out.trim().split('\n').pop()!);
	});
}

const gitRepoSetup = `
	import { execFileSync } from 'node:child_process';
	import { mkdirSync, writeFileSync } from 'node:fs';
	import { join } from 'node:path';
	import { CheckQueue } from ${mod('checkQueue')};
	import { confirmDefaultBranchFailure, reportDefaultBranchOutcome } from ${mod('checkDefaultBranchFailure')};

	const [root] = process.argv.slice(1);
	const repo = join(root, 'repo');
	const home = join(root, 'home');
	mkdirSync(repo, { recursive: true });
	const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
	git('init', '-b', 'main');
	git('config', 'user.name', 'Test');
	git('config', 'user.email', 'test@example.com');
	writeFileSync(join(repo, 'app.txt'), 'base\\n');
	git('add', '.');
	mkdirSync(join(repo, 'packages/desktop/tests/e2e'), { recursive: true });
	writeFileSync(join(repo, 'packages/desktop/tests/e2e/project-overview-native.spec.ts'), '');
	mkdirSync(join(repo, 'packages/hub'), { recursive: true });
	for (const file of ['first.ts', 'second.ts', 'third.ts']) writeFileSync(join(repo, 'packages/hub', file), '');
	git('add', '.');
	git('commit', '-m', 'base');
	writeFileSync(join(repo, 'packages/hub/NotificationsServerFactory.ts'), '');
	const base = git('rev-parse', 'HEAD');
	const baseTree = git('rev-parse', 'HEAD^{tree}');
	writeFileSync(join(repo, 'app.txt'), 'candidate\\n');
	git('add', '.');
	git('commit', '-m', 'candidate');
	const head = git('rev-parse', 'HEAD');
	const headTree = git('rev-parse', 'HEAD^{tree}');
	const queue = new CheckQueue(home);
	const check = { id: 'packages/desktop/tests/e2e/project-overview-native.spec.ts', command: ['true'], browser: true };
	const plan = { mode: 'focused', checks: [check] };
	const candidate = { repo, base, commit: head, tree: headTree };
`;

const confirmedFailureScript = `${gitRepoSetup}
	let baseRuns = 0;
	const runOnBase = async () => {
		baseRuns += 1;
		return { status: 'failed', exitCode: 1, durationMs: 120, survivors: [], log: { path: '/tmp/base-smoke.log', bytes: 64 } };
	};
	const failed = { detail: 'desktop smoke failed', check, log: '/tmp/candidate-smoke.log' };
	const first = await confirmDefaultBranchFailure({
		queue, candidate, plan, failed, signal: new AbortController().signal,
		now: () => Date.UTC(2026, 11, 19, 10, 49, 40), runOnBase
	});
	const second = await confirmDefaultBranchFailure({
		queue, candidate, plan, failed, signal: new AbortController().signal,
		now: () => Date.UTC(2026, 11, 19, 10, 55, 0), runOnBase
	});
	const escalated = [];
	const fixes = [];
	await reportDefaultBranchOutcome(
		{ id: 'e5e04e80-26df-4533-9e74-2a1e5ec058df', repo, commit: head, item: 'run641', pr: 2261, owner: 'Chief of Staff', release: false, priority: 'normal' },
		{ status: 'failed', base, tree: headTree, batch: [head], checks: [], elapsedMs: 100, failedCheckId: check.id, defaultBranchFailure: first },
		{
			escalateDefaultBranchFailure: async (req, res) => { escalated.push({ req, res }); },
			recordDefaultBranchFix: async (req, res) => { fixes.push({ req, res }); }
		}
	);
	queue.close();
	console.log(JSON.stringify({ base, baseTree, baseRuns, first, second, escalatedCount: escalated.length, fixCount: fixes.length }));
`;

const candidateOnlyScript = `${gitRepoSetup}
	let baseRuns = 0;
	const runOnBase = async () => {
		baseRuns += 1;
		return { status: 'passed', exitCode: 0, durationMs: 50, survivors: [], log: { path: '/tmp/base-pass.log', bytes: 10 } };
	};
	const failed = { detail: 'candidate broke smoke', check, log: '/tmp/candidate-fail.log' };
	const candidateOnly = await confirmDefaultBranchFailure({ queue, candidate, plan, failed, signal: new AbortController().signal, runOnBase });
	const cachedCandidateOnly = await confirmDefaultBranchFailure({ queue, candidate, plan, failed, signal: new AbortController().signal, runOnBase });
	const timeoutFailure = await confirmDefaultBranchFailure({
		queue, candidate, plan, failed: { detail: 'timed out', kind: 'timeout', check }, signal: new AbortController().signal, runOnBase
	});
	const escalated = [];
	const fixes = [];
	const deps = {
		escalateDefaultBranchFailure: async (req, res) => { escalated.push({ req, res }); },
		recordDefaultBranchFix: async (req, res) => { fixes.push({ req, res }); }
	};
	await reportDefaultBranchOutcome(
		{ id: 'req-cand-only', repo, commit: head, item: 'item01', release: false, priority: 'normal' },
		{ status: 'failed', base, tree: headTree, batch: [head], checks: [], elapsedMs: 100, failedCheckId: check.id },
		deps
	);
	await reportDefaultBranchOutcome(
		{ id: 'req-healthy', repo, commit: head, item: 'item02', release: false, priority: 'normal' },
		{ status: 'passed', base, tree: headTree, batch: [head], checks: [{ id: check.id, source: 'executed' }], elapsedMs: 100 },
		deps
	);
	queue.close();
	console.log(JSON.stringify({
		baseRuns,
		candidateOnly: candidateOnly ?? null,
		cachedCandidateOnly: cachedCandidateOnly ?? null,
		timeoutFailure: timeoutFailure ?? null,
		escalatedCount: escalated.length,
		fixCount: fixes.length
	}));
`;

test('confirms default-branch failure on exact base revision and caches repeat confirmations', async () => {
	const result = await runBun(confirmedFailureScript);
	expect(result.baseRuns).toBe(1);
	expect(result.first).toMatchObject({
		checkId: 'packages/desktop/tests/e2e/project-overview-native.spec.ts',
		base: result.base,
		baseTree: result.baseTree,
		log: '/tmp/base-smoke.log'
	});
	expect(result.second).toEqual(result.first);
	expect(result.escalatedCount).toBe(1);
	expect(result.fixCount).toBe(0);
});

test('does not escalate candidate-only failures or healthy queued checks', async () => {
	const result = await runBun(candidateOnlyScript);
	expect(result.baseRuns).toBe(1);
	expect(result.candidateOnly).toBeNull();
	expect(result.cachedCandidateOnly).toBeNull();
	expect(result.timeoutFailure).toBeNull();
	expect(result.escalatedCount).toBe(0);
	expect(result.fixCount).toBe(1);
});

test('base confirmation requires all candidate files and caches each file list separately', async () => {
	const result = await runBun(`${gitRepoSetup}
		const calls = [];
		const compare = (command, id = 'static:types:packages/hub') => confirmDefaultBranchFailure({
			queue, candidate, plan, signal: new AbortController().signal,
			failed: { check: { id, cwd: 'packages/hub', command }, detail: 'failed' },
			runOnBase: async (_, check) => {
				const file = check.command.at(-1);
				calls.push(file);
				return { status: file === 'second.ts' ? 'passed' : 'failed', survivors: [], log: { path: file } };
			}
		});
		const missing = 'NotificationsServerFactory.ts';
		const missingTest = await compare(['bun', 'test', 'new.test.ts'], 'packages/hub/new.test.ts');
		const mixed = await compare(['tsc-files', 'first.ts', missing]);
		const lint = await compare(['bun', 'x', '--no-install', 'eslint', '--no-warn-ignored', '--', missing], 'static:lint:packages/hub');
		const first = await compare(['tsc-files', 'first.ts']);
		const repeat = await compare(['tsc-files', 'first.ts']);
		const second = await compare(['tsc-files', 'second.ts']);
		const third = await compare(['tsc-files', 'third.ts']);
		queue.close();
		console.log(JSON.stringify({ calls, missingTest, mixed, lint, first, repeat, second, third }));
	`);
	expect(result.mixed, 'missing base file must not be confirmed').toBeUndefined();
	expect(result.missingTest).toBeUndefined();
	expect(result.lint).toBeUndefined();
	expect(result.calls).toEqual(['first.ts', 'second.ts', 'third.ts']);
	expect(result.first).toMatchObject({ checkId: 'static:types:packages/hub', log: 'first.ts' });
	expect(result.repeat).toEqual(result.first);
	expect(result.second).toBeUndefined();
	expect(result.third.log).toBe('third.ts');
});

test('failed base setup cannot establish failure of a check that never ran', async () => {
	const result = await runBun(`${gitRepoSetup}
		const smoke = { id: 'smoke', command: ['true'] };
		const outcome = await confirmDefaultBranchFailure({
			queue, candidate, signal: new AbortController().signal,
			plan: { checks: [smoke], setup: [{ id: 'setup:1', command: ['false'] }] },
			failed: { check: smoke, detail: 'candidate failed' }
		});
		queue.close();
		console.log(JSON.stringify({ outcome }));
	`);
	expect(result.outcome).toBeUndefined();
}, 35_000);
