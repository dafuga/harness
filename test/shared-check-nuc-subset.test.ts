import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { fixture, git } from './shared-checks.fixture';

const proof = `
import {mock} from 'bun:test';
import {nucReceipt} from './scripts/shared-checks/checkScheduling';
const [repo,base,commit,tree,mode]=process.argv.slice(1);
const id='test/cli/render-unit.test.ts';
const reviewed={id,cwd:'.',command:['/bin/sh','-c','bun x vitest run '+id],timeoutMs:600000};
const rest={id:'static:types:.',cwd:'.',command:['tsc-files','src/unreviewed.ts']};
const plan={mode:'focused',importsChecked:true,checks:[rest,reviewed]};
const candidate={repo,base,commit,tree};
const nonce=crypto.randomUUID();
const signature=nucReceipt(candidate,plan,'plan');
const expected=nucReceipt(candidate,plan,nonce);
if(mode==='changed') rest.command.push('another.ts');
if(mode==='unsafe')reviewed.command[2]+=' && false';
const steps=[];
const cacheModule=await import('./scripts/shared-checks/checkCache');
 mock.module('./scripts/shared-checks/checkCache',()=>({...cacheModule,trustedCheckRemote:()=>true}));
mock.module('./scripts/shared-checks/checkPlanning',()=>({checkPlan:async()=>plan,installCheckDependencies:{id:'mock-install'},installCheckChromium:{id:'mock-browser'}}));
mock.module('./scripts/shared-checks/checkInvocation',()=>({runCheck:async(snapshot,step)=>{
 if(!snapshot.directory.startsWith(process.env.HOME+'/.local/'))throw Error('wrong worktree');
 steps.push(step.id);
 return {status:mode==='fail'?'failed':'passed'};
},runCheckAttempt:async()=>({status:'passed'})}));
const {nucWorker}=await import('./scripts/shared-checks/checkPrimaryShard');
process.chdir(repo);
Object.defineProperty(process,'platform',{value:'linux'});
Object.defineProperty(process,'arch',{value:'x64'});
const status=await nucWorker(new AbortController().signal,[base,commit,tree,nonce,signature]);
console.log(JSON.stringify({status,steps,expected}));
`;

test.each(['pass', 'changed', 'unsafe', 'fail'])(
	'MOCK full-plan binding for mixed NUC subset %s',
	(mode) => {
		const { folder, home, repo, first } = fixture();
		try {
			const state = join(home, '.local/state/harness/shared-checks');
			mkdirSync(state, { recursive: true });
			mkdirSync(join(home, '.config/harness'), { recursive: true });
			writeFileSync(join(home, '.config/harness/tracker.json'), '{"node":"dcnuc3"}');
			writeFileSync(join(state, 'linux-worker'), 'harbor-mbp-2\n');
			git(repo, 'remote', 'add', 'origin', repo);
			const base = git(repo, 'rev-parse', 'main');
			const tree = git(repo, 'rev-parse', first + '^{tree}');
			const output = execFileSync('bun', ['-e', proof, repo, base, first, tree, mode], {
				env: {
					HOME: home,
					PATH: process.env.PATH,
					GIT_ALLOW_PROTOCOL: 'file',
					GIT_CONFIG_NOSYSTEM: '1'
				},
				encoding: 'utf8',
				timeout: 10000
			})
				.trim()
				.split('\n');
			const { status, steps, expected } = JSON.parse(output.pop()!);
			expect(status).toBe(mode === 'pass' ? 0 : 75);
			expect(output).toEqual(mode === 'pass' ? [expected] : []);
			const executed = mode === 'fail' ? ['mock-install'] : [];
			expect(steps).toEqual(
				mode === 'pass' ? ['mock-install', 'test/cli/render-unit.test.ts'] : executed
			);
		} finally {
			rmSync(folder, { recursive: true, force: true });
		}
	}
);

test('routes the reviewed checks in a heavy plan and preserves the Mac launch smoke', async () => {
	const { nucSelection } = await import('../scripts/shared-checks/checkScheduling');
	const cwd = 'packages/desktop';
	const browser = (name: string) => ({
		id: cwd + '/tests/e2e/' + name + '.spec.ts',
		cwd,
		command: ['/bin/sh', '-c', 'bun x playwright test tests/e2e/' + name + '.spec.ts'],
		browser: true,
		timeoutMs: 600000
	});
	const types = {
		id: 'static:types:.',
		cwd: '.',
		command: ['tsc-files', 'scripts/shared-checks/checkWorker.ts']
	};
	const chromium = browser('agent-model-choices');
	const mac = browser('project-overview-electron');
	const plan = {
		mode: 'focused' as const,
		importsChecked: true as const,
		checks: [types, mac, chromium]
	};
	expect(nucSelection(plan)?.checks).toEqual([types, chromium]);
	expect(nucSelection({ ...plan, checks: [mac, chromium] })?.checks).toEqual([chromium]);
	expect(nucSelection({ ...plan, checks: [mac] })).toBeUndefined();
	expect(nucSelection({ ...plan, checks: [chromium, chromium] })).toBeUndefined();
	expect(
		nucSelection({ ...plan, checks: [{ ...chromium, command: [...chromium.command, 'extra'] }] })
	).toBeUndefined();
});

test('the installed release splits static and browser work without losing units', async () => {
	const { nucSelection } = await import('../scripts/shared-checks/checkScheduling');
	const { planCheck, unitTestCommand } = await import('../scripts/run-checks');
	const { rootUnitTimeoutMs } = await import('../scripts/shared-checks/checkTimeouts');
	const matrix = planCheck([]);
	const checks = matrix.steps.map((id) => ({
		id,
		command: id === 'test:unit' ? unitTestCommand : ['bun', ...matrix.command(id)],
		timeoutMs: id === 'test:unit' ? rootUnitTimeoutMs : 3600000
	}));
	const plan = { mode: 'release' as const, checks };
	const remote = nucSelection(plan)!;
	expect(remote).toBeDefined();
	const local = checks.filter((c) => !remote.checks.includes(c));
	expect(local.map((c) => c.id)).toContain('typecheck');
	expect(local.map((c) => c.id)).toContain('test:unit');
	expect(remote.checks.map((c) => c.id)).toEqual(
		expect.arrayContaining(['build:kernel', 'test:e2e', 'check:hub', 'check:desktop'])
	);
	expect(new Set([...local, ...remote.checks]).size).toBe(checks.length);
	checks.find((c) => c.id === 'test:unit')!.timeoutMs++;
	expect(nucSelection(plan)).toBeUndefined();
});

test('release needs both proofs and drains the sibling after rejection', () => {
	const script = `
 import {joinReleaseShards} from './scripts/shared-checks/checkNucPublisher';
 const steps=[{id:'lint',key:'k',source:'executed'}];
 const pass=Promise.resolve(steps);
 const ok=await joinReleaseShards(Promise.resolve('receipt'),pass,'receipt');
 const stale=await joinReleaseShards(Promise.resolve('stale'),pass,'receipt');
 const missing=await joinReleaseShards(Promise.resolve('receipt'),Promise.resolve(undefined),'receipt');
 let finished=false;
 const delayed=new Promise(resolve=>setTimeout(()=>{finished=true;resolve(steps)},10));
 const failure=await joinReleaseShards(Promise.reject(Error('offline')),delayed,'receipt').catch(e=>e.message);
 console.log(JSON.stringify([ok===steps,stale,missing,failure,finished]));
`;
	expect(JSON.parse(execFileSync('bun', ['-e', script], { encoding: 'utf8' }))).toEqual([
		true,
		null,
		null,
		'offline',
		true
	]);
});

test('harness test checks accepts release flags and refuses an unknown pin before submission', () => {
	const invalid = 'untracked-commit-that-does-not-exist-70v4h3';
	const result = spawnSync(
		'bun',
		['src/index.ts', 'test', 'checks', '--release', '--exact', '--commit', invalid, '--json'],
		{ encoding: 'utf8' }
	);
	expect(result.status).toBe(1);
	expect(result.stderr).toContain('git rev-parse');
	expect(result.stderr).not.toContain('Queued shared check');
});
