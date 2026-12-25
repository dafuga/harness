import { shareNative } from '../scripts/shared-checks/checkUnitPeer';
import { nativeBatches } from '../scripts/shared-checks/TestFactory/checkUnitBatches';
import { runNativeBatch } from '../scripts/shared-checks/checkUnitThread';
import { poolTemporaryDirectory } from '../scripts/shared-checks/checkUnitBuild';
import { expect, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { acquire, prepareWorktree } from '../scripts/shared-checks/checkUnitSupervisor';
import { rssMiB } from '../scripts/shared-checks/checkUnitMetrics';
import { readUnitPool, statusFile } from '../src/services/execution-runtimes/unitPoolStatus';
import { recordBranch, branchState, cacheKeys } from '../scripts/shared-checks/checkUnitHistory';

test('the dedicated checkout follows main without modifying sibling files or a user tree', async () => {
	const home = mkdtempSync(join(tmpdir(), 'pool-home-'));
	const repo = join(home, 'project');
	const pool = join(home, 'main');
	const sibling = join(home, 'sibling');
	const git = (...args: string[]) =>
		execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
	try {
		mkdirSync(repo);
		writeFileSync(sibling, 'preserve');
		git('init', '-qb', 'main');
		git('config', 'user.name', 'Test');
		git('config', 'user.email', 'test@example.invalid');
		git('config', 'commit.gpgsign', 'false');
		writeFileSync(join(repo, 'sample'), 'one');
		git('add', 'sample');
		git('commit', '-qm', 'one');
		const first = branchState(repo);
		recordBranch(first);
		expect(branchState(repo).changed).toEqual([]);
		await prepareWorktree(repo, pool, first.head);
		writeFileSync(join(repo, 'sample'), 'two');
		git('commit', '-qam', 'two');
		const next = branchState(repo);
		expect(next.changed).toEqual(['sample']);
		// Reproduce an interrupted switch after Git populated the index and working files.
		git('-C', pool, 'read-tree', '-u', next.head, '--reset');
		writeFileSync(join(pool, 'sample'), 'local');
		await expect(prepareWorktree(repo, pool, next.head)).rejects.toThrow('clean');
		expect(readFileSync(join(pool, 'sample'), 'utf8')).toBe('local');
		writeFileSync(join(pool, 'sample'), 'two');
		await prepareWorktree(repo, pool, next.head);
		expect(git('-C', pool, 'rev-parse', 'HEAD')).toBe(next.head);
		expect(git('-C', pool, 'status', '--porcelain')).toBe('');
		expect(readFileSync(join(pool, 'sample'), 'utf8')).toBe('two');
		await expect(prepareWorktree(repo, repo, first.head)).rejects.toThrow('detached');
		expect(readFileSync(sibling, 'utf8')).toBe('preserve');
		expect(readFileSync(join(repo, 'sample'), 'utf8')).toBe('two');
		expect(acquire(join(home, 'owner'))).toBe(true);
		expect(acquire(join(home, 'owner'))).toBe(false);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});
test('memory counts descendants only, independent of ps order', () => {
	expect(rssMiB(2, '4 3 1024\n2 1 1024\n9 1 4096\n3 2 1024')).toBe(3);
});
test('fresh bounded pool reports reach Computers and expire after a missed heartbeat', () => {
	const home = mkdtempSync(join(tmpdir(), 'pool-report-'));
	try {
		const path = statusFile(home);
		mkdirSync(dirname(path), { recursive: true });
		const part = {
			id: 'Test pool abc123',
			role: '1 browser / 1 Vitest / 480 MiB RSS',
			status: '1 active / 4 slots'
		};
		writeFileSync(path, JSON.stringify({ activeTests: 1, testSlotLimit: 4, testParts: [part] }));
		expect(readUnitPool(home)).toMatchObject({
			activeTests: 1,
			testSlotLimit: 4,
			testParts: [part]
		});
		expect(readUnitPool(home, Date.now() + 60000)).toEqual({});
		writeFileSync(path, 'invalid');
		expect(readUnitPool(home)).toEqual({});
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test('workers keep healthy temp storage and fall back locally when inodes run out', () => {
	const root = mkdtempSync(join(tmpdir(), 'harness-worker-temp-'));
	try {
		const sibling = join(root, 'sibling');
		writeFileSync(sibling, 'safe');
		expect(poolTemporaryDirectory(root, { files: 100, ffree: 90 })).toBeUndefined();
		expect(poolTemporaryDirectory(root, { files: 0, ffree: 0 })).toBeUndefined();
		const target = poolTemporaryDirectory(root, { files: 100, ffree: 0 });
		expect(poolTemporaryDirectory(root, { files: 1048576, ffree: 52 })).toBe(target);
		expect(target).toBe(join(root, 'packages/hub/.cache/unit-temp'));
		writeFileSync(join(target!, 'test'), 'local');
		expect(readFileSync(sibling, 'utf8')).toBe('safe');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('stopping the pool releases its Playwright preview server', () => {
	const root = mkdtempSync(join(process.cwd(), '.pool-stop-'));
	const hub = join(root, 'packages/hub');
	mkdirSync(hub, { recursive: true });
	try {
		writeFileSync(
			join(hub, 'preview.cjs'),
			`
 const fs=require('node:fs')
 setTimeout(()=>process.exit(1),15000).unref()
 const server=require('node:http').createServer((req,res)=>res.end('ready'))
 server.listen(0,'127.0.0.1',()=>{fs.writeFileSync('owner',String(process.pid));console.log('LISTENING')})
 `
		);
		writeFileSync(
			join(hub, 'playwright.units.config.ts'),
			`
 export default {webServer:{command:'node preview.cjs',wait:{stdout:/LISTENING/}},reporter:'line'}
 `
		);
		writeFileSync(
			join(hub, 'wait.spec.ts'),
			`
 import {test} from '@playwright/test'
 import {writeFileSync} from 'node:fs'
 test('hold',async()=>{writeFileSync('ready','yes');await new Promise(r=>setTimeout(r,15000))})
 `
		);
		const script = `
 import {launchPoolRunner} from './scripts/shared-checks/checkUnitPoolRunner'
 const root=process.argv.at(-1)
 const runner=launchPoolRunner(root,1,true,'unused')
 try{
 for(let n=0;n<100&&!await Bun.file(root+'/packages/hub/ready').exists();n++)await Bun.sleep(50)
 if(!await Bun.file(root+'/packages/hub/ready').exists())throw Error('Playwright never ready')
 }finally{runner.stop();await runner.exited}
 `;
		execFileSync('bun', ['-e', script, root], {
			timeout: 12000,
			stdio: ['ignore', 'ignore', 'pipe']
		});
		const pid = Number(readFileSync(join(hub, 'owner'), 'utf8'));
		expect(() => process.kill(pid, 0)).toThrow(/ESRCH/);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}, 15000);

test('native peer keeps desktop local, validates the pin, retains reds and returns unfinished files', async () => {
	const jobs = [
		'packages/desktop/test/app.test.ts',
		...Array.from({ length: 130 }, (_, i) => 'test/t' + i + '.test.ts')
	].map((testFile) => ({ testFile, id: 'vitest:' + testFile, files: [testFile] }));
	const fixture = (pin: string) => ({
		node: 'nuc',
		command: [
			process.execPath,
			'-e',
			`
 console.log(JSON.stringify({native:true,pin:'${pin}',trial:false}));
 const rl=require('readline').createInterface({input:process.stdin});
 let done=false;
 rl.on('line',line=>{
 if(done)process.exit(1);
 done=true;
 console.log(JSON.stringify(JSON.parse(line).map(id=>({id,elapsedMs:1,error:'red'}))))
 })`,
			'--'
		]
	});
	const queue = nativeBatches(jobs);
	expect(queue.map((batch) => batch.length)).toEqual([1, 16, 16, 16, 16, 16, 16, 16, 16, 2]);
	expect(await shareNative('pin', queue, fixture('old'))).toEqual([]);
	expect(queue.flat()).toHaveLength(jobs.length);
	const rows = await shareNative('pin', queue, fixture('pin'));
	expect(rows.length).toBeGreaterThan(0);
	expect(rows.every((r) => r.host === 'nuc' && r.error === 'red')).toBe(true);
	expect(queue.flat()).toContain(jobs[0]);
	expect([...queue.flat(), ...rows].map((r) => r.id).sort()).toEqual(jobs.map((j) => j.id).sort());
});

test('native timeout leaves no worker executing after the coordinator exits', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'native-timeout-'));
	const fork =
		"const fs=require('fs');fs.writeFileSync('status','started');setTimeout(()=>fs.writeFileSync('status','orphan'),1800)";
	const parent =
		"require('child_process').spawn(process.execPath,['-e'," +
		JSON.stringify(fork) +
		']);setTimeout(()=>{},4000)';
	try {
		expect(await runNativeBatch(dir, ['-e', parent], 1200)).toBe('timeout');
		await new Promise((r) => setTimeout(r, 1400));
		expect(readFileSync(join(dir, 'status'), 'utf8')).toBe('started');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 12000);

test('cache keys walk shared imports once and invalidate only their consumers', () => {
	const shared = 'scripts/shared-checks/checkUnitHistory.ts';
	const graph = new Map([[shared, ['core']]]);
	graph.set('a', [shared, 'leaf']).set('leaf', ['a']);
	const hashes = new Map([shared, 'core', 'a', 'leaf', 'b'].map((file) => [file, '1']));
	const jobs = ['a', 'b'].map((id) => ({ id, files: [id] }));
	const get = graph.get.bind(graph);
	let visits = 0;
	graph.get = (name) => {
		if (name === 'core') visits++;
		return get(name);
	};
	const before = cacheKeys(graph, hashes, jobs);
	expect(visits).toBe(1);
	hashes.set('leaf', '2');
	const after = cacheKeys(graph, hashes, jobs);
	expect(after[0]).not.toBe(before[0]);
	expect(after[1]).toBe(before[1]);
	hashes.set('core', '2');
	expect(cacheKeys(graph, hashes, jobs).every((key, i) => key !== after[i])).toBe(true);
});
