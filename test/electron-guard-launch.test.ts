import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	alive,
	freePercent
} from '../output/built-factories/TestFactory/steps/prepare-env/electron-guard/host';
import { limits } from '../output/built-factories/TestFactory/steps/prepare-env/electron-guard/policy';
import { useFakeElectron } from './support/fakeElectron';

const steps = join(
	import.meta.dirname,
	'../output/built-factories/TestFactory/steps/prepare-env/electron-guard'
);
const guard = join(steps, 'guard-electron.ts');
const groupModule = join(steps, 'group.ts');
/** These start real (fake-Electron) processes and need the memory the guard asks for. */
const roomy = freePercent() >= limits.launchFreePercent;
const fx = useFakeElectron();

function launch(mode: string, env: Record<string, string> = {}) {
	const child = spawn('bun', [guard, join(fx.root, 'app.js'), mode], {
		env: {
			...process.env,
			HARNESS_ELECTRON_BIN: fx.fake,
			HARNESS_ELECTRON_STATE_DIR: join(fx.root, 'state'),
			HARNESS_ELECTRON_WAIT_MS: '0',
			...env
		}
	});
	fx.started.push(child);
	let output = '';
	child.stderr.on('data', (data) => (output += data));
	const done = new Promise<number | null>((resolve) => child.on('close', resolve));
	const up = async () => {
		await expect.poll(() => output, { timeout: 15_000 }).toContain('Debugger listening');
		return Number(readFileSync(join(fx.root, 'pid'), 'utf8'));
	};
	return { child, done, up, output: () => output };
}
const gone = (pid: number) => expect.poll(() => alive(pid), { timeout: 10_000 }).toBe(false);
const held = () => existsSync(join(fx.root, 'state/lock'));

describe.runIf(roomy)('guarded Electron launch', () => {
	test.each([
		['pass', 0],
		['fail', 3]
	])('closes after %s and frees the lock', async (mode, code) => {
		const run = launch(mode);
		expect(await run.done).toBe(code);
		await gone(Number(readFileSync(join(fx.root, 'pid'), 'utf8')));
		expect(held()).toBe(false);
	});
	test.each(['SIGINT', 'SIGTERM', 'SIGKILL'] as const)(
		'closes when the launcher gets %s',
		async (name) => {
			const run = launch('wait');
			const pid = await run.up();
			run.child.kill(name);
			await run.done;
			await gone(pid);
		}
	);
});

describe.runIf(roomy)('guarded Electron limits', () => {
	test('allows one per computer', async () => {
		const first = launch('wait');
		await first.up();
		const second = launch('pass');
		expect(await second.done).toBe(1);
		expect(second.output()).toContain('Only one runs per computer');
		expect(first.child.exitCode).toBeNull();
		first.child.kill('SIGTERM');
		await first.done;
	});
	test('stops above its memory limit with a clear error', async () => {
		const run = launch('grow', { HARNESS_ELECTRON_LIMIT_MIB: '150' });
		expect(await run.done).not.toBe(0);
		expect(run.output()).toContain('over the 150 MiB limit');
		await gone(Number(readFileSync(join(fx.root, 'pid'), 'utf8')));
	}, 30_000);
	test('refuses to start under the free memory floor', async () => {
		const run = launch('pass', { HARNESS_ELECTRON_FREE_FLOOR: '101' });
		expect(await run.done).toBe(1);
		expect(run.output()).toContain('memory is free');
		expect(existsSync(join(fx.root, 'pid'))).toBe(false);
	});
});

describe.runIf(roomy)('guarded Electron isolation', () => {
	test.runIf(process.platform === 'darwin')(
		'runs in its own memory group, not its launcher’s',
		async () => {
			const run = launch('wait');
			const pid = await run.up();
			const script = `const g=await (await import(${JSON.stringify(groupModule)})).groupReader();console.log(JSON.stringify(process.argv.slice(1).map(Number).map(g)))`;
			const ids = [pid, process.pid, run.child.pid!].map(String);
			const [own, shell, launcher] = JSON.parse(
				execFileSync('bun', ['-e', script, '--', ...ids], { encoding: 'utf8' })
			);
			expect(own).toMatch(/^\d+$/);
			expect([shell, launcher]).not.toContain(own);
			expect(launcher).toBe(shell);
			run.child.kill('SIGTERM');
			await run.done;
		}
	);
});
