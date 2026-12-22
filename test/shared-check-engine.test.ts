import { nativeVitestArgs, runNativeBatch } from '../scripts/shared-checks/checkUnitThread';
import { snapshot } from './support/resourceFixture';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import {
	pinError,
	runLanes,
	runAffectedUnits,
	runSelection,
	selectUnits
} from '../scripts/shared-checks/checkUnitRun';
import { branchState, recordBranch } from '../scripts/shared-checks/checkUnitHistory';

test('a passed branch with no changes returns a pinned receipt without starting a pool', async () => {
	const root = mkdtempSync(join(tmpdir(), 'units-'));
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
	try {
		git('init', '-q', '-b', 'topic');
		copyFileSync('.gitignore', join(root, '.gitignore'));
		git('add', '.gitignore');
		const identity = ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid'];
		git(...identity, 'commit', '-m', 'initial');
		const commit = git('rev-parse', 'HEAD');
		await expect(runAffectedUnits(root, { commit, base: commit })).resolves.toMatchObject({
			passed: true,
			total: 0
		});
		expect(branchState(root).last).toBeUndefined();
		recordBranch(branchState(root));
		await expect(runAffectedUnits(root, { commit })).resolves.toMatchObject({
			head: commit,
			tree: git('rev-parse', 'HEAD^{tree}'),
			passed: true,
			base: commit,
			total: 0,
			rows: []
		});
		await expect(runAffectedUnits(root, { commit: 'a'.repeat(40) })).rejects.toThrow('mismatch');
		expect(() => selectUnits(root, { base: 'HEAD' })).toThrow('full base');
		expect(() => selectUnits(root, { only: 'one', full: true })).toThrow('filtered');
		const reports = join(root, '.harness/e2e-artifacts/harness-e2e-14c7fdb0');
		mkdirSync(reports, { recursive: true });
		writeFileSync(join(reports, 'run-summary.json'), '{}');
		expect(pinError(root, commit)).toBeUndefined();
		writeFileSync(join(root, 'dirty'), 'change');
		expect(pinError(root, commit)).toContain('clean checkout');
		await expect(runAffectedUnits(root, { commit })).rejects.toThrow('clean checkout');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

import { executeCompareWithMain } from '../output/built-factories/LandFactory/steps/compare-with-main/compare-with-main';

const vault = 'packages/reports/src/components/projects-sessions/hub-home/VaultPage.svelte';
const counts = 'packages/reports/test/components/home-counts.test.ts';

test('Vault rebuild includes the existing home counts source reader', () => {
	for (const file of [vault, vault.replace('.svelte', '.css')]) {
		const ids = selectUnits(process.cwd(), { changed: [file] }).jobs.map((j) => j.id);
		expect(ids.includes('vitest:' + counts)).toBe(true);
		expect(ids).toContain('page-VaultPage-default-phone');
		expect(ids.includes('page-TasksPage-default-phone')).toBe(false);
	}
}, 30000);

function initReaderRepository(
	root: string,
	git: (...args: string[]) => string,
	write: (path: string, text: string) => void
) {
	git('init', '-qb', 'main');
	git('config', 'user.name', 'Fixture');
	git('config', 'user.email', 'test@example.invalid');
	git('config', 'commit.gpgsign', 'false');
	write('.gitignore', 'node_modules/\nnode_modules\n');
	symlinkSync(join(process.cwd(), 'node_modules'), join(root, 'node_modules'), 'dir');
	write(
		'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json',
		'{"contracts":{},"pages":{}}'
	);
	write('specification/units/.keep', '');
}
/** What LandFactory decides about results that had no failure on the base. */
async function landingOf(base: string, rows: object[]) {
	const { comparison } = await executeCompareWithMain({
		change: { baseCommit: base },
		'validated-request': { targets: [], acceptTolerances: true },
		'unit-receipt': {
			status: 'completed',
			rows: rows.map((row) => ({ ...row, kind: 'code' })),
			baseline: [],
			missing: []
		}
	});
	return comparison;
}

test('a failing cross-package reader blocks landing even with visual tolerance', async () => {
	const root = mkdtempSync(join(tmpdir(), 'units-readers-'));
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
	const write = (path: string, text: string) => {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	};
	try {
		initReaderRepository(root, git, write);
		write(vault, 'contrast');
		write(
			'packages/hub/test/read.ts',
			`import {readFileSync} from 'node:fs';
			import {resolve} from 'node:path';
			export const page = readFileSync(resolve(import.meta.dirname,
				'../../reports/src/components/projects-sessions/hub-home/VaultPage.svelte'), 'utf8');`
		);
		write('packages/hub/test/barrel.ts', "export {page} from './read.js';");
		const reader = 'packages/hub/test/reader.test.ts';
		write(
			reader,
			`import {expect,test} from 'vitest'; import {page} from './barrel';
			test('contrast', () => expect(page).toContain('contrast'));`
		);
		write('packages/hub/test/other.test.ts', "throw Error('unrelated')");
		git('add', '.');
		git('commit', '-qm', 'before');
		const base = git('rev-parse', 'HEAD');
		write(vault, 'broken');
		git('commit', '-qam', 'rebuild');
		const id = 'vitest:' + reader;
		const selection = selectUnits(root, { base }).jobs.map((j) => j.id);
		expect(selection).toContain(id);
		// It never ran, so what it reads is unknown and it runs on any change.
		expect(selection).toContain('vitest:packages/hub/test/other.test.ts');
		const result = await runSelection(root, { only: id });
		expect(result.passed).toBe(false);
		expect(result.rows[0]?.error).toContain('contrast');
		expect(await landingOf(base, result.rows)).toMatchObject({
			status: 'blocked',
			tolerated: [],
			blocking: [{ id }]
		});
		write(vault, 'contrast');
		git('commit', '-qam', 'repair');
		expect((await runSelection(root, { only: id })).passed).toBe(true);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}, 30000);

test('native affected suites scale to free resources and respect the enclosing reservation', async () => {
	const idle = snapshot({
		usableCores: 8,
		logicalCores: 8,
		cpuAvailableCores: 8,
		memoryTotalBytes: 64 * 2 ** 30,
		memoryAvailableBytes: 48 * 2 ** 30
	});
	const monitor = { home: tmpdir(), snapshot: async () => idle };
	expect(await nativeVitestArgs(403, {}, monitor)).toContain('--maxWorkers=6');
	expect(await nativeVitestArgs(2, {}, monitor)).toContain('--maxWorkers=2');
	expect(await nativeVitestArgs(100, { HARNESS_RESOURCE_CPUS: '2' }, monitor)).toContain(
		'--maxWorkers=2'
	);
	expect(await nativeVitestArgs(100, { HARNESS_RESOURCE_MEMORY_MIB: '3072' }, monitor)).toContain(
		'--maxWorkers=1'
	);
	expect(
		await nativeVitestArgs(
			100,
			{},
			{ ...monitor, snapshot: async () => ({ ...idle, memoryAvailableBytes: 7 * 2 ** 30 }) }
		)
	).toContain('--maxWorkers=1');
});

test('a native batch deadline is reported separately from test assertions', async () => {
	expect(await runNativeBatch(process.cwd(), ['-e', 'setTimeout(()=>{},30000)'], 250)).toBe(
		'timeout'
	);
	expect(await runNativeBatch(process.cwd(), ['-e', 'process.exit(1)'], 5000)).toBe('failed');
	expect(await runNativeBatch(process.cwd(), ['-e', 'process.exit(0)'], 5000)).toBe('passed');
});

test('native and browser jobs overlap within the reservation and drain before returning', async () => {
	for (const slots of [1, 2, 3, 8]) {
		const events: string[] = [];
		const rows = await runLanes(
			slots,
			async (cap) => {
				events.push('native ' + cap());
				await new Promise((r) => setTimeout(r, 15));
				events.push('done');
				return [1];
			},
			async (contexts) => {
				events.push('pool ' + contexts);
				return [2];
			}
		);
		expect(rows).toEqual([1, 2]);
		if (slots < 3) expect(events).toEqual(['native Infinity', 'done', 'pool ' + slots]);
		else
			expect(events).toEqual(
				slots === 3 ? ['native 1', 'pool 1', 'done'] : ['native 5', 'pool 2', 'done']
			);
	}
	let finished = false;
	await expect(
		runLanes(
			4,
			async () => {
				await new Promise((r) => setTimeout(r, 10));
				finished = true;
				return [];
			},
			async () => {
				throw Error('pool failed');
			}
		)
	).rejects.toThrow('pool failed');
	expect(finished).toBe(true);
});
