import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { expect, test } from 'vitest';
import { createTempDirectory } from './support/temporary';

const proof = `
import { Database } from 'bun:sqlite';
import { join } from 'node:path';
import { writeFileSync,readFileSync,existsSync,mkdirSync,readdirSync } from 'node:fs';
import { checkGit } from './scripts/shared-checks/checkGit';
import { publisher } from './scripts/shared-checks/checkNucPublisher';
const home=process.env.HOME;
const state=join(home,'.local/state/harness/shared-checks');
const mode=process.argv[1];
mkdirSync(state,{recursive:true});
writeFileSync(join(state,'sibling'),'untouched');
const repo=join(home,'repo');
checkGit(home,['init','-q',repo]);
checkGit(repo,['remote','add','origin',mode==='trust'?'https://example.invalid/repo':'https://github.com/dafuga/harness.git']);
const marker=join(state,'linux-worker');
if(mode==='existing')writeFileSync(marker,'other');
if(mode==='conflict')writeFileSync(join(state,'exact-pull'),'');
const db=new Database(join(state,'worker.sqlite'));
if(mode==='busy')db.exec('BEGIN IMMEDIATE');
const stop=new AbortController();
const before=readdirSync(state);
let active,refused=false;
try{
 const work=publisher({home,repo,node:mode==='wrong'?'other':mode==='primary'?'daniel-primary-mbp':'harbor-mbp-2',platform:'darwin',ci:false},mode!=='dry',stop.signal);
 if(existsSync(marker))active=readFileSync(marker,'utf8');
 stop.abort();
 await work;
}catch{refused=true;}
const same=JSON.stringify(before)===JSON.stringify(readdirSync(state));
db.close();
console.log(JSON.stringify({active,refused,same,
sibling:readFileSync(join(state,'sibling'),'utf8'),after:existsSync(marker)?readFileSync(marker,'utf8'):null}));
`;
test.each(['primary', 'dry', 'publish', 'busy', 'wrong', 'trust', 'conflict', 'existing'])(
	'MOCK MB2 queue marker %s',
	async (mode) => {
		const home = await createTempDirectory('mock-mb2-');
		try {
			const result = execFileSync('bun', ['-e', proof, mode], {
				env: {
					HOME: home,
					PATH: process.env.PATH,
					GIT_ALLOW_PROTOCOL: 'file',
					GIT_CONFIG_NOSYSTEM: '1'
				},
				encoding: 'utf8',
				timeout: 5000
			});
			const expected = ['publish', 'primary'].includes(mode) ? 'dcnuc3\n' : undefined;
			const kept = mode === 'existing' ? 'other' : null;
			expect(JSON.parse(result.trim().split('\n').at(-1)!)).toEqual({
				active: kept ?? expected,
				refused: !['primary', 'dry', 'publish'].includes(mode),
				same: true,
				sibling: 'untouched',
				after: kept
			});
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	}
);

test('admits installed scenarios and rejects shell changes and native spot tests', async () => {
	const { nucSelection } = await import('../scripts/shared-checks/checkScheduling');
	const name = 'adapter.projects-sessions-tracker-tmux-adapter-tracker-managed-usage';
	const portable = {
		id: 'examples-' + name + ':examples',
		cwd: '.',
		timeoutMs: 180000,
		command: [
			'/bin/sh',
			'-c',
			'bun test/verification-output.ts vitest test/examples/' + name + '.test.ts'
		]
	};
	const mac = {
		id: 'mac-tracker-inbox:mac-tracker-inbox',
		cwd: 'packages/desktop',
		timeoutMs: 180000,
		browser: true,
		command: [
			'/bin/sh',
			'-c',
			'bun ../../test/verification-output.ts playwright tests/e2e/mac-tracker-inbox.spec.ts'
		]
	};
	const plan = { mode: 'focused' as const, importsChecked: true as const, checks: [mac, portable] };
	expect(nucSelection(plan)?.checks).toEqual([portable]);
	portable.command[2] += ' && false';
	expect(nucSelection(plan)).toBeUndefined();
});

test('admits only the installed ordered release commands', async () => {
	const { nucSelection } = await import('../scripts/shared-checks/checkScheduling');
	const { planCheck, unitTestCommand } = await import('../scripts/run-checks');
	const release = planCheck([]);
	const checks = release.steps.map((id) => ({
		id,
		command: id === 'test:unit' ? unitTestCommand : ['bun', ...release.command(id)],
		timeoutMs: 3600000
	}));
	const plan = { mode: 'release' as const, checks };
	expect(nucSelection(plan)).toBe(plan);
	checks.reverse();
	expect(nucSelection(plan)).toBeUndefined();
});

test('routes nested browser, video and kernel checks from a shared plan', async () => {
	const { nucSelection } = await import('../scripts/shared-checks/checkScheduling');
	const checks = [
		{
			id: 'component-catalog-previews:previews',
			cwd: 'packages/reports/tests/e2e',
			browser: true,
			timeoutMs: 5400000,
			command: ['/bin/sh', '-c', 'bun x playwright test explorer-shell-component-catalog.spec.ts']
		},
		{
			id: 'kernel-build:cargo',
			cwd: '.',
			browser: false,
			timeoutMs: 600000,
			command: ['/bin/sh', '-c', 'bun run check:kernel']
		},
		{
			id: 'invocation-boundary:boundary',
			cwd: '.',
			browser: false,
			timeoutMs: 600000,
			command: ['/bin/sh', '-c', 'bun run src/index.ts kernel bench --boundary']
		},
		...['interaction', 'search'].map((feature) => {
			const name = 'platform-' + feature + '-video-pilot';
			return {
				id: name + ':record-video-pilot',
				cwd: '.',
				browser: true,
				timeoutMs: feature === 'search' ? 900000 : 600000,
				command: [
					'/bin/sh',
					'-c',
					'bun packages/reports/tests/e2e/record-video-pilot.ts ' +
						name +
						' --focused-platform-check'
				]
			};
		})
	];
	const plan = { mode: 'focused' as const, importsChecked: true as const, checks };
	expect(nucSelection(plan)).toBe(plan);
	checks[0].cwd = '../outside';
	expect(nucSelection(plan)?.checks).toEqual(checks.slice(1));
});

test('MOCK TestFactory routes portable work only to an available NUC and protects browser work', async () => {
	const { testFactoryPlacement } = await import('../scripts/shared-checks/checkTestFactory');
	const plan = {
		mode: 'focused' as const,
		checks: [{ id: 'packages/desktop/example.test.ts', command: ['vitest'], browser: false }]
	};
	const placement = {
		kind: 'build' as const,
		needs_ram_gb: 2,
		needs_cores: 1,
		recommended: 'dcnuc3',
		ranked: [
			{
				node: 'dcnuc3',
				role: 'other' as const,
				status: 'ok' as const,
				fits: true,
				score: 1,
				reasons: []
			}
		]
	};
	const place = () => testFactoryPlacement(plan, 'daniel-primary-mbp', placement);
	const gate = place()!;
	expect(gate.partKey).toBe('packages/desktop');
	const active = gate.leases.acquire('dcnuc3', gate.partKey, 1)!;
	try {
		expect(place()).toBeUndefined();
	} finally {
		active.release();
	}
	expect(place()?.partKey).toBe(gate.partKey);
	plan.checks[0].browser = true;
	expect(place()).toBeUndefined();
	plan.checks[0].browser = false;
	placement.ranked[0].fits = false;
	expect(place()).toBeUndefined();
});

test('MOCK primary offers container checks before applying the local browser prohibition', async () => {
	const { isolatedTransport } = await import('./shared-check-result.fixture');
	const home = await createTempDirectory('container-nuc-');
	try {
		const proof = isolatedTransport(home, 'container');
		expect(proof.offered, JSON.stringify(proof.result)).toBe(true);
		expect(proof.status).toBe('passed');
		expect(proof.refs).toBe('');
		expect(proof.local).toEqual([]);
		expect(proof.result.checks[0].id).toBe('e2e:container:hub-web');
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
}, 15000);
