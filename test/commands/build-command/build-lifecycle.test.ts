import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { ExpectedCliError } from '../../../src/core/errors';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import { runHarness } from '../../support/cli';
import { withTempDir, withTempRepo } from '../../support/temporary';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

async function runBuild(fake: ReturnType<typeof fakePorts>) {
	return runTaskBuild(receiptFixture(), buildPlanFixture(), fake.ports, async () => undefined);
}

async function setupSyncFixture(root: string) {
	const bin = join(root, 'bin');
	const log = join(root, 'sync.log');
	await mkdir(bin, { recursive: true });
	for (const pkg of ['packages/hub', 'packages/reports']) {
		await mkdir(join(root, pkg), { recursive: true });
		await writeFile(
			join(root, pkg, 'tsconfig.json'),
			JSON.stringify({ extends: './.svelte-kit/tsconfig.json' })
		);
	}
	await writeFile(
		join(bin, 'bun'),
		`#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const rel = path.relative(${JSON.stringify(root)}, process.cwd());
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ rel, args: process.argv.slice(2) }) + '\\n');
fs.mkdirSync(path.join(process.cwd(), '.svelte-kit'), { recursive: true });
fs.writeFileSync(path.join(process.cwd(), '.svelte-kit', 'tsconfig.json'), '{}');
`,
		{ mode: 0o755 }
	);
	return { bin, log };
}

async function readSyncLog(log: string) {
	const raw = await readFile(log, 'utf8').catch(() => '');
	return raw
		.trim()
		.split('\n')
		.filter(Boolean)
		.map((line) => JSON.parse(line) as { rel: string; args: string[] });
}

async function setupPlanGateTracker(root: string, item: Record<string, unknown>) {
	const bin = join(root, 'bin');
	await mkdir(bin, { recursive: true });
	await writeFile(join(bin, 'config.json'), JSON.stringify({ item }));
	await writeFile(
		join(bin, 'tracker'),
		`#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const store = path.join(__dirname, 'tracker.json');
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const state = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store)) : { calls: [] };
const args = process.argv.slice(2);
state.calls.push(args);
fs.writeFileSync(store, JSON.stringify(state));
const [action] = args;
if (action === 'check') console.log(JSON.stringify({ open: [], ignored: [] }));
else if (action === 'show') console.log(JSON.stringify({ ...config.item, notes_log: [] }));
else if (action === 'list') console.log('[]');
else if (action === 'add') console.log(JSON.stringify({ id: 'newitem001', parent: config.item.id, project: 'harness', title: args[1] }));
else if (action === 'launch') console.log(JSON.stringify({ id: args[1], auto: 'launched' }));
else if (action === 'note') process.exit(0);
else process.exit(2);
`,
		{ mode: 0o755 }
	);
	return {
		bin,
		env: { PATH: bin + delimiter + process.env.PATH, HARNESS_ANALYTICS_DISABLED: '1' }
	};
}

describe('harness build prepare svelte-kit sync', () => {
	test('runs svelte-kit sync for affected SvelteKit packages missing .svelte-kit/tsconfig.json and skips synced ones', async () => {
		await withTempDir('build-svelte-kit-sync-', async (root) => {
			const { bin, log } = await setupSyncFixture(root);
			const prevPath = process.env.PATH;
			process.env.PATH = bin + delimiter + (prevPath ?? '');
			try {
				const live = taskBuildPorts(root, 'zv81my49pj');
				const fake1 = fakePorts();
				fake1.ports.prepareSvelteKit = live.prepareSvelteKit;
				expect((await runBuild(fake1)).status).toBe('built');
				expect(await readSyncLog(log)).toEqual([
					{ rel: 'packages/hub', args: ['run', 'svelte-kit', 'sync'] },
					{ rel: 'packages/reports', args: ['run', 'svelte-kit', 'sync'] }
				]);
				const fake2 = fakePorts();
				fake2.ports.prepareSvelteKit = live.prepareSvelteKit;
				await runBuild(fake2);
				expect(await readSyncLog(log)).toHaveLength(2);
			} finally {
				process.env.PATH = prevPath;
			}
		});
	});
});

describe('harness build rerun task IDs', () => {
	test('rerunning --from <item> suffixes task and feature IDs when immutable IDs already exist', async () => {
		const existingTasks = new Set(['build-zv81my49pj-pill', 'build-zv81my49pj-pill-r2']);
		const existingFeatures = new Set(['build-zv81my49pj']);
		const fake = fakePorts();
		const baseAdd = fake.ports.add;
		fake.ports.add = async (input) => {
			const id = String(input.id);
			if (existingTasks.has(id))
				throw new ExpectedCliError('Task id already exists; wanted contracts are immutable.');
			existingTasks.add(id);
			return baseAdd(input);
		};
		const baseFeature = fake.ports.feature;
		fake.ports.feature = async (input) => {
			if (existingFeatures.has(input.id))
				throw new ExpectedCliError('Feature context is immutable; use a new feature id.');
			existingFeatures.add(input.id);
			return baseFeature(input);
		};
		const result = await runBuild(fake);
		expect(result.status).toBe('built');
		expect(result.taskBuild!.feature).toBe('build-zv81my49pj-r2');
		expect(result.taskBuild!.parts[0].task).toBe('build-zv81my49pj-pill-r3');
		expect(fake.added.find((input) => input.id === 'build-zv81my49pj-pill-r3')).toMatchObject({
			id: 'build-zv81my49pj-pill-r3',
			feature: 'build-zv81my49pj-r2'
		});
	});
});

async function readTrackerCalls(bin: string): Promise<string[][]> {
	const raw = await readFile(join(bin, 'tracker.json'), 'utf8').catch(() => '{"calls":[]}');
	return (JSON.parse(raw) as { calls: string[][] }).calls;
}

describe('harness build page plan-approval gate', () => {
	test(
		'refuses to create a Build page tracker item when no approved design or plan exists (CatalogPage)',
		() =>
			withTempRepo(async ({ root, git }) => {
				const item = { id: 'k54jh30000', title: 'Build page: CatalogPage', project: 'harness' };
				const { bin, env } = await setupPlanGateTracker(root, item);
				await writeFile(join(root, 'README.md'), 'project');
				git('add', 'README.md');
				git('commit', '-qm', 'fixture');
				const out = await runHarness(
					['build', 'page', 'CatalogPage', '--goal', 'Build CatalogPage'],
					root,
					false,
					env
				);
				const calls = await readTrackerCalls(bin);
				expect(out.exitCode).not.toBe(0);
				expect(out.stderr).toContain('CatalogPage');
				expect(out.stderr).toContain('approved plan');
				expect(calls.some((c) => ['add', 'launch', 'note'].includes(c[0]))).toBe(false);
			}),
		60_000
	);

	test(
		'refuses to create a Build page tracker item without --from when only an approved design exists (VaultSettingsPage)',
		() =>
			withTempRepo(async ({ root, git }) => {
				const item = { id: 'k54jh30001', title: 'Build page: VaultSettingsPage', project: 'harness' };
				const { bin, env } = await setupPlanGateTracker(root, item);
				await mkdir(join(root, 'designs/pages'), { recursive: true });
				const manifest = { version: 1, page: 'VaultSettingsPage', decision: 'approved', approvalItem: 'tbwr73ezn0', revision: '466f2480236432e8300740c16f70219861cf6d8c', artboards: [], library: [] };
				await writeFile(join(root, 'designs/pages/VaultSettingsPage.json'), JSON.stringify(manifest));
				git('add', 'designs/pages/VaultSettingsPage.json');
				git('commit', '-qm', 'approved design');
				const out = await runHarness(['build', 'page', 'VaultSettingsPage', '--goal', 'Build VaultSettingsPage'], root, false, env);
				const calls = await readTrackerCalls(bin);
				expect(out.exitCode).not.toBe(0);
				expect(out.stderr).toContain('designs/pages/VaultSettingsPage.json');
				expect(calls.some((c) => ['add', 'launch'].includes(c[0]))).toBe(false);
			}),
		60_000
	);
});
