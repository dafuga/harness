import { describe, expect, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fixture, git } from './shared-checks.fixture';
import { mkdirSync, readdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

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
	const cacheModule=await import('./scripts/shared-checks/checkCache');
 mock.module('./scripts/shared-checks/checkCache', () => ({...cacheModule,trustedCheckRemote: () => mode !== 'origin'}));
	mock.module('./scripts/shared-checks/checkPlanning', () => ({
		checkPlan: async () => plan, installCheckDependencies: {id: 'mock-install'}, installCheckChromium: {id: 'mock-browser'}
	}));
	mock.module('./scripts/shared-checks/checkInvocation', () => ({
		runCheck: async ({directory}, step) => {
			if (!directory.startsWith(process.env.HOME + '/.local/')) throw Error('outside test home');
			steps.push(step.id);
			if (mode === 'dirty') writeFileSync(directory + '/src/utils/values.js','changed');
			return {status: mode === 'failure' ? 'failed' : 'passed'};
		},
		runCheckAttempt: async () => ({ status: 'passed' })
	}));
	const { nucWorker } = await import('./scripts/shared-checks/checkPrimaryShard');
	process.chdir(repo);
	const signature = nucReceipt(candidate,plan,'plan');
	const args = [base,commit,mode === 'tree' ? base : tree,nonce,mode === 'plan' ? 'a'.repeat(64) : signature];
	const status = await nucWorker(new AbortController().signal,args).catch(() => 75);
	console.log(JSON.stringify({status,steps,expected:nucReceipt(candidate,plan,nonce)}));
`;

function isolatedNucResult(mode: string) {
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

describe.skipIf(process.platform !== 'linux' || process.arch !== 'x64')(
	'MOCK Linux exact worker',
	() => {
		test.each(['valid', 'disabled', 'origin', 'tree', 'plan', 'dirty', 'failure'])(
			'runs %s in an isolated snapshot',
			(mode) => {
				const result = isolatedNucResult(mode);
				expect(result.files).toEqual(['linux-worker']);
				expect(result.sibling).toBe('untouched');
				expect(result.status).toBe(mode === 'valid' ? 0 : 75);
				expect(result.output).toEqual(mode === 'valid' ? [result.expected] : []);
				if (mode === 'valid')
					expect(result.steps).toEqual([
						'mock-install',
						'setup:1',
						'static:types:.',
						'test/tracker-ember-routing.test.ts'
					]);
				else
					expect(result.steps).toEqual(['dirty', 'failure'].includes(mode) ? ['mock-install'] : []);
			}
		);
	}
);
