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

const transportProof = String.raw`
	import { mock } from 'bun:test';
	import { writeFileSync } from 'node:fs';
	import { checkGit, emptyCheckCommit } from './scripts/shared-checks/checkGit';
	import { CheckQueue } from './scripts/shared-checks/checkQueue';
	import { nucReceipt } from './scripts/shared-checks/checkScheduling';
	const [repo,remote,first,second,mode] = process.argv.slice(1);
	Object.defineProperty(process, "platform", { value: "darwin" });
	const queue = new CheckQueue(process.env.HOME);
	const id = 'test/resource-scripts.test.ts';
	const plan = {mode:'focused', importsChecked:true,checks:[
		{id,cwd:'.',timeoutMs:600000,command:['/bin/sh','-c','bun x vitest run '+id]}
	]};
	let attempted = false, offered = false;
	const local = [];
	const single=mode==='single'||mode==='container';
 const dispatch=await import('./scripts/shared-checks/checkPrimaryDispatch');
 mock.module('./scripts/shared-checks/checkPrimaryDispatch',()=>({...dispatch,currentCheckPlacement:()=>({ranked:['dcnuc3','daniel-primary-mbp'].map(node=>({node,status:'ok',fits:true,reasons:[]}))})}));
 if(mode==='container'){
   const {planContainerE2eCheck}=await import('./scripts/shared-checks/e2eContainerPlan');
   plan.checks.splice(0,1,await planContainerE2eCheck(process.cwd(),'hub-web'));
 } else
 if(single)plan.checks.push({id:'packages/desktop/tests/e2e/project-overview-electron.spec.ts',cwd:'packages/desktop',browser:true,timeoutMs:600000,command:['/bin/sh','-c','bun x playwright test tests/e2e/project-overview-electron.spec.ts']});
 if(mode.startsWith('split')) {
		plan.checks.unshift({id:'static:types:.',cwd:'.',command:['tsc-files','src/other.ts']});
		plan.checks.push({id:'test/other.test.ts',cwd:'.',timeoutMs:600000,command:['/bin/sh','-c','bun x vitest run test/other.test.ts']});
	}
	const cache = await import('./scripts/shared-checks/checkCache');
	mock.module('./src/services/execution-runtimes/ResourceQueueService',()=>({ResourceQueueService:class {close(){}}}));
	mock.module('./src/utils/execution-runtimes/withMacHeavyTestLane',()=>({withMacHeavyTestLane:async(_o,run)=>run(process.env,async()=>{})}));
	mock.module('./scripts/shared-checks/checkInvocation',()=>({runCheck:async(snapshot,step)=>{
		if ((!single && !queue.result('primary')) || queue.result('peer')) throw Error('competing MB2 work');
		local.push(step.id);
		return {status:mode==='split-fail'?'failed':'passed',durationMs:1,log:{path:'MOCK'}};
	}}));
	mock.module('./src/utils/reports-media/run-isolated/runIsolated',()=>({
		runIsolated: async () => { attempted = true; throw Error('unexpected command'); }
	}));
	mock.module('./scripts/shared-checks/checkCache',()=>({ ...cache, trustedCheckRemote: r => r === repo, SharedCheckCache:class extends cache.SharedCheckCache {constructor(q,c,r){super(q,c,r??'origin')} hasCandidateReceipt(){return false}} }));
	mock.module('./scripts/shared-checks/checkPlanning',()=>({ checkPlan: async () => plan,installCheckDependencies:{id:"mock-install"},installCheckChromium:{id:"mock-browser"} }));
	if(single)mock.module('./scripts/shared-checks/checkProof',()=>({existingProof:()=>new Map(),refreshSharedProof:()=>{}}));
 const { workCheckQueue } = await import('./scripts/shared-checks/checkWorker');
	const prefix = 'refs/harness/nuc/v1/';
	const git = (...args) => checkGit(remote,args);
	const put = (ref,data) => {
		const oid = emptyCheckCommit(remote,JSON.stringify(data)+'\n',true);
		git('update-ref',prefix+ref,oid,'0'.repeat(40));
		return oid;
	};
	const previous = ['busy','expired'].includes(mode) && put('offer',{
		base:git('rev-parse','main'),commit:first,tree:git('rev-parse',first+'^{tree}'),
		nonce:crypto.randomUUID(),signature:'a'.repeat(64),owner:crypto.randomUUID(),
		expires:Date.now()+(mode==='busy'?60000:-1000)
	});
	const fakeWorker = () => {
		const offer = git('for-each-ref','--format=%(objectname)',prefix+'offer');
		if (!offer || offer===previous || offered) return;
		offered = true;
		const job = JSON.parse(git('show','-s','--format=%B',offer));
		const lease = 'refs/harness/check-inflight/v1/'+job.tree;
		const owner = git('show','-s','--format=%B',lease).split('\n')[2];
		if (!owner || job.owner !== owner || job.commit !== second || job.expires <= Date.now() ||
			job.expires > Date.now()+900000 || job.signature !== nucReceipt(job,plan,'plan')) throw Error('invalid offer');
		const claim = put('claims/'+job.nonce,{offer:mode==='foreign'?first:offer,worker:crypto.randomUUID()});
		const signed = mode==='split-omit'?{...plan,checks:plan.checks.slice(0,2)}:plan;
		const receipt = nucReceipt(job,signed,mode==='replay'?'old':job.nonce);
		if (mode==='lost') git('update-ref',lease,first);
		if (mode==='replace') git('update-ref',prefix+'offer',first);
		if (mode==='disable') writeFileSync(queue.home+'/linux-worker','off');
		if (mode==='cancel') queue.cancel(repo,'peer');
		put('results/'+job.nonce,{offer,claim:mode==='mismatch'?first:claim,receipt});
	};
	for (const [id,commit] of (single?[['peer',second]]:[['primary',first],['peer',second]]))
		queue.add({id,repo,commit,exact:!single,release:false,priority:'normal'});
	const timer = setInterval(fakeWorker,50);
	try {
		await workCheckQueue(queue,{signal:AbortSignal.timeout(6000),note:async()=>{},
			routeCandidate:single,run:single?async(...args)=>(await import('./scripts/shared-checks/checkExecution')).executeCandidate(queue,...args):async()=>{await Bun.sleep(200);return {status:'passed',checks:[],elapsedMs:200}}});
		console.log(JSON.stringify({attempted,offered,local,result:queue.result('peer'),status:queue.result('peer')?.status,
			pending:queue.pending().map(r=>r.id),refs:git('for-each-ref','--format=%(refname)','refs/harness')}));
	} finally { clearInterval(timer); queue.close(); }
`;

export function isolatedTransport(home: string, mode: string) {
	const { folder, repo, first, second } = fixture();
	try {
		const remote = join(folder, 'origin.git');
		git(repo, 'clone', '--bare', '--quiet', repo, remote);
		git(repo, 'remote', 'add', 'origin', remote);
		mkdirSync(join(home, '.config/harness'), { recursive: true });
		writeFileSync(
			join(home, '.config/harness/tracker.json'),
			JSON.stringify({ node: mode === 'container' ? 'daniel-primary-mbp' : 'harbor-mbp-2' })
		);
		writeFileSync(join(home, 'linux-worker'), 'dcnuc3');
		if (mode.startsWith('exact-')) writeFileSync(join(home, mode), 'reserved');
		const output = execFileSync('bun', ['-e', transportProof, repo, remote, first, second, mode], {
			env: {
				HOME: home,
				PATH: process.env.PATH,
				TRACKER_RUN_ID: '1',
				HARNESS_CHECK_ALLOW_LOCAL_E2E: '0',
				GIT_ALLOW_PROTOCOL: 'file',
				GIT_CONFIG_NOSYSTEM: '1'
			},
			encoding: 'utf8',
			timeout: 12000
		});
		return JSON.parse(output);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}
