import { execFileSync } from 'node:child_process';
import { fixture, git } from './shared-checks.fixture';
import { mkdirSync, readdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ChildProcessByStdio } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import type { Readable } from 'node:stream';
import type { Measurement } from './shared-checks.test.types';

export function readCheckResult(
	child: ChildProcessByStdio<null, Readable, Readable>,
	started: number
): Promise<Measurement> {
	return new Promise((resolve, reject) => {
		let stdout = '',
			stderr = '';
		const timeout = setTimeout(() => child.kill('SIGTERM'), 55_000);
		child.stdout.on('data', (chunk) => {
			stdout += String(chunk);
		});
		child.stderr.on('data', (chunk) => {
			stderr += String(chunk);
		});
		child.on('error', (error) => {
			clearTimeout(timeout);
			reject(error);
		});
		child.on('close', (code) => {
			clearTimeout(timeout);
			try {
				resolve({
					code,
					result: JSON.parse(stdout),
					wallMs: Math.round(performance.now() - started)
				});
			} catch {
				reject(new Error(`Check command exited ${code}: ${stderr}\n${stdout}`));
			}
		});
	});
}

const workerProof = `
	import { mock } from 'bun:test';
	import { writeFileSync } from 'node:fs';
	import { nucReceipt } from './scripts/shared-checks/checkScheduling';
	const [repo,base,commit,tree,mode] = process.argv.slice(1);
	const candidate = {repo, base, commit, tree};
	const nonce = crypto.randomUUID();
	const id = 'test/tracker-ember-routing.test.ts';
	const setup = JSON.parse(await Bun.file('harness.verify.json').text()).setup[1];
	const plan = { mode: 'focused', importsChecked: true,
		setup: [{id: 'setup:1', command: ['/bin/sh', '-c', setup.command], timeoutMs: setup.timeoutMs}],
		checks: [
			{id:'static:types:.',cwd:'.',command:['tsc-files',id]},
			{id, cwd:'.', command:['/bin/sh','-c','bun x vitest run ' + id], timeoutMs:600000, browser:false}
		] };
	const steps = [];
	mock.module('./scripts/shared-checks/checkCache', () => ({trustedCheckRemote: () => mode !== 'origin'}));
	mock.module('./scripts/shared-checks/checkPlanning', () => ({
		checkPlan: async () => plan, installCheckDependencies: {id: 'mock-install'}
	}));
	mock.module('./scripts/shared-checks/checkInvocation', () => ({
		runCheck: async ({directory}, step) => {
			if (!directory.startsWith(process.env.HOME + '/.local/')) throw Error('outside test home');
			steps.push(step.id);
			if (mode === 'dirty') writeFileSync(directory + '/src/utils/values.js','changed');
			return {status: mode === 'failure' ? 'failed' : 'passed'};
		}
	}));
	const { nucWorker } = await import('./scripts/shared-checks/checkPrimaryShard');
	process.chdir(repo);
	const signature = nucReceipt(candidate,plan,'plan');
	const args = [base,commit,mode === 'tree' ? base : tree,nonce,mode === 'plan' ? 'a'.repeat(64) : signature];
	const status = await nucWorker(new AbortController().signal,args).catch(() => 75);
	console.log(JSON.stringify({status,steps,expected:nucReceipt(candidate,plan,nonce)}));
`;

export function isolatedNucResult(mode: string) {
	const { folder, home, repo, first } = fixture();
	const state = join(home, '.local/state/harness/shared-checks');
	try {
		mkdirSync(state, { recursive: true });
		mkdirSync(join(home, '.config/harness'), { recursive: true });
		writeFileSync(join(home, '.config/harness/tracker.json'), '{"node":"dcnuc3"}');
		writeFileSync(join(state, 'linux-worker'), mode === 'disabled' ? '' : 'harbor-mbp-2');
		writeFileSync(join(home, 'sibling'), 'untouched');
		git(repo, 'remote', 'add', 'origin', repo);
		const base = git(repo, 'rev-parse', 'main');
		const tree = git(repo, 'rev-parse', first + '^{tree}');
		const output = execFileSync('bun', ['-e', workerProof, repo, base, first, tree, mode], {
			env: { HOME: home, PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1' },
			encoding: 'utf8',
			timeout: 15000
		})
			.trim()
			.split('\n');
		return {
			...JSON.parse(output.pop()!),
			output,
			files: readdirSync(state),
			sibling: readFileSync(join(home, 'sibling'), 'utf8')
		};
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

const transportProof = `
	import { runNuc } from './scripts/shared-checks/checkPrimaryDispatch';
	const candidate = {base:'a'.repeat(40),commit:'b'.repeat(40),tree:'c'.repeat(40),signature:'d'.repeat(64)};
	const signal = new AbortController().signal;
	const run = job => runNuc(process.env.HOME, job, 'e'.repeat(36), signal);
	const valid = await run(candidate);
	const invalid = await run({...candidate,commit:candidate.commit+';exit'});
	console.log(JSON.stringify({valid,invalid}));
`;

export function isolatedTransport(home: string) {
	const bin = join(home, '.local/bin');
	mkdirSync(bin, { recursive: true });
	mkdirSync(join(home, '.local/state/harness/shared-checks/linux-runtime'), { recursive: true });
	writeFileSync(join(home, 'sibling'), 'untouched');
	writeFileSync(
		join(bin, 'tracker'),
		[
			'#!/bin/sh',
			'set -eu',
			'printf "%s\\n" "$@" >> "$HOME/args"',
			'for arg do last="$arg"; done',
			'exec /bin/sh -c "$last"'
		].join('\n'),
		{ mode: 0o700 }
	);
	writeFileSync(
		join(bin, 'bun'),
		['#!/bin/sh', 'set -eu', 'printf "%s\\n" "$@" > "$HOME/job"', 'echo MOCK'].join('\n'),
		{ mode: 0o700 }
	);
	const output = execFileSync('bun', ['-e', transportProof], {
		env: { HOME: home, PATH: process.env.PATH },
		encoding: 'utf8',
		timeout: 15000
	});
	const read = (name: string) => readFileSync(join(home, name), 'utf8').trim().split('\n');
	return {
		result: JSON.parse(output),
		args: read('args'),
		job: read('job'),
		sibling: read('sibling')
	};
}
