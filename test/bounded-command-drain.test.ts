import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	BoundedCommandAdapter,
	commandDeadlines
} from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { collectFixture, fakeCommand } from './support/boundedCommandDrain';
import { withTempDir } from './support/temporary';

function verify(result: Awaited<ReturnType<typeof collectFixture>>, code: number) {
	expect(result.code).toBe(code);
	expect(result.stderr && result.stdout, 'lost delayed command footer').toBe(true);
	expect(result.events.filter((e) => e === 'close')).toHaveLength(1);
	expect(result.events).toEqual(expect.arrayContaining(['stdout', 'stderr', 'exit']));
}

test('direct exit 101 preserves delayed binary and text through both EOFs', async () => {
	verify(await collectFixture('direct', 'stdout'), 101);
});
test.each(['stdout', 'stderr'] as const)(
	'drains inherited writers after parent exit with %s EOF first',
	async (first) => {
		const code = first === 'stdout' ? 101 : 0;
		const result = await collectFixture('group', first, code);
		verify(result, code);
		expect(result.events[0]).toBe('exit');
		expect(result.events[1]).toBe(first);
	}
);
test('a detached writer can finish beyond the former two-second cutoff', async () => {
	verify(await collectFixture('detached', 'stderr'), 101);
}, 10000);

test('Bun also drains a same-group writer on parent exit 101', () => {
	const path = new URL('./support/boundedCommandDrain.ts', import.meta.url).pathname;
	const code = `import {collectFixture} from ${JSON.stringify(path)};
	console.log(JSON.stringify(await collectFixture('group','stderr')));`;
	const result = execFileSync('bun', ['-e', code], { encoding: 'utf8', timeout: 8500 });
	verify(JSON.parse(result), 101);
}, 10000);

const adapter = new BoundedCommandAdapter();
const held = 'setTimeout(()=>{},5000)';
test('orphan grace bounds a stuck writer without inventing EOF or a second close', async () => {
	await withTempDir('fixture-pipe-', async (cwd) => {
		const pidFile = join(cwd, 'pid');
		const command = fakeCommand(held) + "fs.writeFileSync('pid',String(child.pid));";
		const old = commandDeadlines.orphanPipeMs;
		const events: string[] = [];
		const start = Date.now();
		try {
			Object.assign(commandDeadlines, { orphanPipeMs: 250 });
			const result = await adapter.run('node', ['-e', command], {
				cwd,
				timeoutMs: 3000,
				onSpawn(child) {
					child.stdout!.once('end', () => events.push('stdout'));
					child.stderr!.once('end', () => events.push('stderr'));
					child.on('close', () => events.push('close'));
				}
			});
			expect(result.code).toBe(101);
			expect(result.stderr.length).toBe(339);
			expect(Date.now() - start).toBeLessThan(2000);
			const pid = Number(readFileSync(pidFile, 'utf8'));
			await expect.poll(() => alive(pid), { timeout: 1000 }).toBe(false);
			await expect.poll(() => events.includes('close')).toBe(true);
			expect(events).toEqual(['close']);
		} finally {
			Object.assign(commandDeadlines, { orphanPipeMs: old });
		}
	});
});
function alive(pid: number) {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}
test('a shorter command deadline still stops an inherited writer during drain', async () => {
	const start = Date.now();
	await expect(adapter.run('node', ['-e', fakeCommand(held)], { timeoutMs: 450 })).rejects.toThrow(
		/timed out/
	);
	expect(Date.now() - start).toBeLessThan(2000);
});
test('cancellation after exit settles promptly even for a detached pipe', async () => {
	const controller = new AbortController();
	let cancelledAt = 0;
	await expect(
		adapter.run('node', ['-e', fakeCommand('setTimeout(()=>{},1500)', true)], {
			signal: controller.signal,
			timeoutMs: 3000,
			onSpawn: (child) => {
				child.once('exit', () => {
					cancelledAt = Date.now();
					controller.abort(new Error('fixture cancelled'));
				});
			}
		})
	).rejects.toThrow('fixture cancelled');
	expect(Date.now() - cancelledAt).toBeLessThan(800);
});
test('the combined output cap still applies to an inherited tail', async () => {
	const writer = "setTimeout(()=>require('node:fs').writeSync(1, '12345678'),60)";
	await expect(
		adapter.run('node', ['-e', fakeCommand(writer)], { maxBuffer: 342 })
	).rejects.toMatchObject({
		message: expect.stringMatching(/output limit/),
		stdout: Buffer.from('123'),
		stderr: 'H'.repeat(338) + '\n'
	});
});

test('after EOF the adapter still reaps a same-group helper that dropped both pipes', async () => {
	await withTempDir('fixture-done-', async (cwd) => {
		const writer = `const fs=require('node:fs');fs.writeSync(1,'done');fs.closeSync(1);fs.closeSync(2);${held}`;
		const command = fakeCommand(writer) + "fs.writeFileSync('pid',String(child.pid));";
		const result = await adapter.run('node', ['-e', command], { cwd, timeoutMs: 3000 });
		expect(result.stdout.toString()).toBe('done');
		const pid = Number(readFileSync(join(cwd, 'pid'), 'utf8'));
		await expect.poll(() => alive(pid), { timeout: 1000 }).toBe(false);
	});
});
