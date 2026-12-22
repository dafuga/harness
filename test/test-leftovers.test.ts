import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { runNativeBatch } from '../scripts/shared-checks/checkUnitThread';
import { watchWorkerHome } from '../src/commands/agents-providers/module-task-command/watchWorkerHome';
import type {
	ResourceConfig,
	ResourceJob,
	ResourceSnapshot
} from '../src/core/execution-runtimes/resourceTypes';
import { resourcePolicy } from '../src/services/execution-runtimes/resource-queue-service/resource-policy/resourcePolicy';

const folders: string[] = [];
const folder = () => folders[folders.push(mkdtempSync(join(tmpdir(), 'leftovers-'))) - 1]!;
afterEach(() =>
	folders.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true }))
);
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const now = Date.parse('2026-12-22T12:00:00Z');
const job = (id: string, over: Partial<ResourceJob>): ResourceJob => ({
	id,
	sequence: 1,
	priority: 'coding',
	cpus: 3,
	memoryMiB: 512,
	label: 'Module task CLI',
	ownerPid: 1,
	ownerStarted: 'x',
	state: 'running',
	createdAt: now,
	heartbeatAt: now,
	notice: null,
	...over
});
const gib = 1024 ** 3;
const sample: ResourceSnapshot = {
	status: 'available',
	sampledAt: now,
	logicalCores: 8,
	usableCores: 8,
	cpuAvailableCores: 6,
	cpuUsedPercent: 25,
	memoryTotalBytes: 32 * gib,
	memoryAvailableBytes: 24 * gib,
	memoryPressure: 'normal'
};
const config = {
	cpuReservePercent: 0,
	memoryReservePercent: 10,
	minMemoryReserveMiB: 1024,
	staleSampleMs: 5000
} as ResourceConfig;

it('stops counting a job without a worker start as starting once it is old', () => {
	const granted = (running: Partial<ResourceJob>, cpus = 4) =>
		resourcePolicy(
			[job('running', running), job('next', { state: 'queued', sequence: 2, cpus })],
			sample,
			config,
			now
		).granted;
	expect(granted({ createdAt: now - 3 * 3_600_000 })).toEqual(['next']);
	expect(granted({ createdAt: now - 1000 })).toEqual([]);
	// Reservations together still never pass the computer: 3 running leave 5 of 8.
	expect(granted({ createdAt: now - 3 * 3_600_000 }, 6)).toEqual([]);
});

const leaves = (stay: string) =>
	"require('child_process').spawn(process.execPath,['-e'," +
	JSON.stringify("setTimeout(()=>require('fs').writeFileSync('left','x'),1500)") +
	"],{stdio:'ignore'}).unref();" +
	stay;

it.each([
	['passed', ''],
	['failed', 'process.exit(1)']
])(
	'stops what a test group that %s left running',
	async (result, stay) => {
		const dir = folder();
		expect(await runNativeBatch(dir, ['-e', leaves(stay)], 5000)).toBe(result);
		await sleep(2200);
		expect(existsSync(join(dir, 'left'))).toBe(false);
	},
	12_000
);

it('stops an orphaned worker when its parent or its folder is gone', async () => {
	const parent = spawn(process.execPath, ['-e', 'setTimeout(()=>{},200)']);
	const gone = folder();
	const stopped: string[] = [];
	const releases = [
		watchWorkerHome(() => stopped.push('parent'), { parent: parent.pid, everyMs: 50 }),
		watchWorkerHome(() => stopped.push('folder'), { folder: gone, everyMs: 50 }),
		watchWorkerHome(() => stopped.push('neither'), { everyMs: 50 })
	];
	rmSync(gone, { recursive: true });
	await new Promise((done) => parent.once('exit', done));
	await sleep(200);
	releases.forEach((release) => release());
	expect(stopped.sort()).toEqual(['folder', 'parent']);
});

it('ends a real waiting worker when the process that started it is killed', async () => {
	const dir = folder();
	const cli = join(process.cwd(), 'src/cli/index.ts');
	const run = (command: string, args: string[]) =>
		new Promise((done) => spawn(command, args, { cwd: dir, stdio: 'ignore' }).once('exit', done));
	await run('git', ['init', '-q']);
	await run('git', [
		'-c',
		'user.name=t',
		'-c',
		'user.email=t@t',
		'commit',
		'-qm',
		'x',
		'--allow-empty'
	]);
	const starter =
		"const c=require('child_process').spawn('bun'," +
		JSON.stringify([cli, 'task', 'worker', '--worker', 'w', '--watch']) +
		",{stdio:'ignore'});require('fs').writeFileSync('pid',String(c.pid));setTimeout(()=>{},60000)";
	const parent = spawn(process.execPath, ['-e', starter], { cwd: dir, stdio: 'ignore' });
	await sleep(6000);
	const pid = Number(readFileSync(join(dir, 'pid'), 'utf8'));
	expect(() => process.kill(pid, 0)).not.toThrow();
	parent.kill('SIGKILL');
	await sleep(8000);
	expect(() => process.kill(pid, 0)).toThrow();
}, 40_000);
