import { spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { runShard } from '../scripts/shared-checks/checkNucPull';
import { serve, workerMarker } from '../scripts/shared-checks/checkNucActivation';
import { createTempDirectory } from './support/temporary';

let state: string;
let marker: string;

beforeEach(async () => {
	state = await createTempDirectory('mock-queue-');
	marker = join(state, 'linux-worker');
	writeFileSync(join(state, 'sibling'), 'untouched');
});
afterEach(() => {
	expect(readFileSync(join(state, 'sibling'), 'utf8')).toBe('untouched');
	rmSync(state, { recursive: true, force: true });
});

test('MOCK worker withdraws its marker before unlocking after a failed turn', async () => {
	const release = vi.fn(() => expect(existsSync(marker)).toBe(false));
	const stop = new AbortController();
	await expect(
		serve(
			stop.signal,
			() => workerMarker(state, release),
			async () => {
				expect(readFileSync(marker, 'utf8')).toBe('harbor-mbp-2\n');
				throw new Error('injected');
			}
		)
	).rejects.toThrow('injected');
	expect(release).toHaveBeenCalledOnce();
});

test.each(['existing', 'link', 'replacement', 'edit', 'stop'])(
	'MOCK preserves unrelated state on %s',
	async (mode) => {
		const release = vi.fn();
		const stop = new AbortController();
		if (mode === 'existing') writeFileSync(marker, 'unrelated');
		if (mode === 'link') symlinkSync(join(state, 'sibling'), marker);
		const turn = vi.fn(async () => {
			if (mode === 'replacement') {
				renameSync(marker, join(state, 'old'));
				writeFileSync(marker, 'harbor-mbp-2\n');
			}
			if (mode === 'edit') writeFileSync(marker, 'replacement');
			stop.abort();
		});
		const result = serve(stop.signal, () => workerMarker(state, release), turn);
		if (mode === 'existing' || mode === 'link') {
			await expect(result).rejects.toThrow();
			expect(turn).not.toHaveBeenCalled();
		} else await result;
		expect(release).toHaveBeenCalledOnce();
		if (mode === 'stop') expect(existsSync(marker)).toBe(false);
		else
			expect(readFileSync(marker, 'utf8')).toBe(
				{
					existing: 'unrelated',
					link: 'untouched',
					replacement: 'harbor-mbp-2\n',
					edit: 'replacement'
				}[mode]
			);
	}
);

const cliMock = `
import {mock} from 'bun:test';
import {Database} from 'bun:sqlite';
import {join} from 'node:path';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import * as os from 'node:os';
import * as child from 'node:child_process';
const root=process.cwd()+'/scripts/shared-checks/';
const home=process.env.HOME;
const state=join(home,'.local/state/harness/shared-checks');
const repo=join(state,'linux-runtime');
mkdirSync(join(repo,'scripts/shared-checks'),{recursive:true});
mkdirSync(join(home,'.config/harness'),{recursive:true});
writeFileSync(join(home,'.config/harness/tracker.json'),'{"node":"dcnuc3"}');
writeFileSync(join(repo,'scripts/shared-checks/checkPrimaryShard.ts'),'mock');
const db=new Database(join(state,'queue.sqlite'));
db.exec('CREATE TABLE requests(id TEXT,request TEXT,result TEXT)');
db.close();
writeFileSync(join(state,'worker.sqlite'),'');
mock.module('node:os',()=>({...os,homedir:()=>home,userInfo:()=>({username:'harness',homedir:home})}));
mock.module('node:child_process',()=>({...child,spawnSync:(cmd)=>({status:cmd==='/usr/bin/flock'?0:1})}));
mock.module(root+'checkCache.ts',()=>({trustedCheckRemote:()=>true}));
mock.module(root+'checkScheduling.ts',()=>({nucSelection:()=>undefined}));
mock.module(root+'checkGit.ts',()=>({checkGit:(_,args)=>args[0]==='rev-parse'?repo:''}));
mock.module(root+'checkNucPull.ts',()=>({runShard:()=>{throw Error('unexpected')},pullNuc:async()=>{
 console.log('MOCK pull '+readFileSync(join(state,'linux-worker'),'utf8').trim());
 process.emit('SIGTERM');
}}));
Object.defineProperty(process,'platform',{value:'linux'});
Object.defineProperty(process,'arch',{value:'x64'});
Bun.which=()=>'/mock';
`;

test.each([false, true])(
	'MOCK CLI uses the actual entry and releases the marker, serve=%s',
	(serve) => {
		const preload = join(state, 'mock.ts');
		writeFileSync(preload, cliMock);
		const args = ['--preload', preload, 'scripts/shared-checks/checkNucActivation.ts'];
		if (serve) args.push('--serve');
		const result = spawnSync('bun', args, {
			env: {
				HOME: state,
				PATH: process.env.PATH,
				GIT_ALLOW_PROTOCOL: 'file',
				GIT_CONFIG_NOSYSTEM: '1'
			},
			encoding: 'utf8',
			timeout: 5000
		});
		expect(result.status, result.stderr).toBe(0);
		expect(result.stdout.trim()).toBe(
			serve ? 'MOCK pull harbor-mbp-2' : 'NUC local preflight passed. No remote checks performed.'
		);
		expect(existsSync(join(state, '.local/state/harness/shared-checks/linux-worker'))).toBe(false);
	}
);

test.each([0, 1])('NUC shard owns and cleans disk scratch after exit %i', async (code) => {
	const scripts = join(state, 'scripts/shared-checks');
	mkdirSync(scripts, { recursive: true });
	writeFileSync(
		join(scripts, 'checkPrimaryShard.ts'),
		`
		const fs = require('node:fs');
		const {TMPDIR, TMP, TEMP} = process.env;
		fs.writeFileSync('seen', JSON.stringify([TMPDIR, TMP, TEMP]));
		if (require('node:path').dirname(TMPDIR || '') === process.argv[3]) {
			fs.writeFileSync(TMPDIR + '/leftover', 'test');
			fs.symlinkSync(process.cwd() + '/sibling', TMPDIR + '/link');
		}
		console.log('receipt');
		process.exitCode = ${code};
		`
	);
	const receipt = await runShard({ state, repo: state }, [state], new AbortController().signal);
	const [scratch, tmp, temp] = JSON.parse(readFileSync(join(state, 'seen'), 'utf8'));
	expect(dirname(scratch ?? ''), 'scratch belongs to worker state').toBe(state);
	expect([tmp, temp]).toEqual([scratch, scratch]);
	expect(existsSync(scratch)).toBe(false);
	expect(receipt).toBe(code ? undefined : 'receipt');
});

test('NUC shard leaves no scratch after cancellation', async () => {
	const before = readdirSync(state);
	await expect(runShard({ state, repo: state }, [], AbortSignal.abort())).rejects.toThrow();
	expect(readdirSync(state)).toEqual(before);
});
