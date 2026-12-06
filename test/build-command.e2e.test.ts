import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, delimiter } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempDir, withTempRepo } from './support/temporary';
import { paidCliSpies } from './support/paidCliSpies';

test(
	'build uses the offline tracker across CLI invocations',
	() =>
		withTempDir('build-command-', async (root) => {
			const call = async (...args: string[]) =>
				JSON.parse((await runHarness(['build', ...args], root)).stdout);
			const start = await call(
				'feature',
				'Offline walkthrough',
				'--goal',
				'Exercise the feature journey',
				'--mock'
			);
			expect(start.status).toBe('review');
			expect(start.observations.map((o: { stage: string }) => o.stage)).toEqual([
				'inventory',
				'design'
			]);
			expect(await call('continue', start.item, '--mock')).toEqual(start);
			const end = await call('continue', start.item, '--mock', '--mock-review', start.item);
			expect(end.observations.at(-1)).toMatchObject({ stage: 'video', costUsd: 0 });
			expect(end.status).toBe('complete');
			expect(await call('status', start.item, '--mock', '--json')).toEqual(end);
		}),
	30_000
);

test(
	'design, plan and build in mock mode start no paid model CLI, and mock is refused in production',
	() =>
		withTempDir('build-mock-paid-', async (root) => {
			const spies = await paidCliSpies(root);
			const env = { PATH: spies.path, HARNESS_ANALYTICS_DISABLED: '1' };
			const goal = ['--goal', 'A pilot page', '--mock'];
			const design = await runHarness(['design', 'page', 'Pilot', ...goal], root, true, env);
			expect(design.stderr).toContain('MOCK mode: no model is called.');
			const built = await runHarness(['build', 'page', 'Pilot', ...goal], root, true, env);
			expect(JSON.parse(built.stdout)).toMatchObject({ mode: 'MOCK' });
			const plan = await runHarness(['plan', 'page', 'Pilot', '--mock'], root, false, env);
			expect(plan.exitCode).toBe(1);
			expect(plan.stderr).toMatch(/MOCK plan: no recorded model replies for Pilot\./);
			const production = { ...env, NODE_ENV: 'production' };
			for (const command of ['design', 'plan', 'build']) {
				const refused = await runHarness(
					[command, 'page', 'Pilot', '--mock'],
					root,
					false,
					production
				);
				expect(refused.stderr).toMatch(/MOCK mode is refused in production/);
			}
			expect(await spies.paid()).toBe('');
		}),
	60_000
);

test(
	'live inventory survives an interrupted tracker note and resumes in another checkout',
	() =>
		withTempRepo(async ({ root, git }) => {
			const bin = await trackerFixture(root);
			await writeFile(join(root, 'README.md'), 'project');
			git('add', 'README.md');
			git('commit', '-qm', 'fixture');
			const base = git('rev-parse', 'HEAD');
			const env = { PATH: bin + delimiter + process.env.PATH, HARNESS_ANALYTICS_DISABLED: '1' };
			const run = (...args: string[]) => runHarness(['build', ...args], root, true, env);
			const start = await runHarness(
				['build', 'page', 'List', '--from', 'testitem'],
				root,
				false,
				env
			);
			expect(start.exitCode).toBe(1);
			expect(start.stderr).toMatch(/Tracker note failed/);
			const before = JSON.parse((await run('status', 'testitem')).stdout);
			expect(before).toMatchObject({
				mode: 'live',
				status: 'recording-inventory',
				goal: 'A single list',
				inventory: { baseCommit: base, operation: 'create' }
			});
			const recorded = JSON.parse((await run('continue', 'testitem')).stdout);
			expect(recorded).toMatchObject({
				status: 'design-routed',
				designRoute: {
					item: 'designchild',
					model: 'claude-haiku-5-5',
					effort: 'medium',
					cli: 'claude'
				}
			});
			await expectHaikuLaunch(bin, 'designchild', 1);
			expect(git('rev-parse', 'HEAD')).toBe(base);
			expect(git('show', 'build/testitem:README.md')).toBe('project');
			await withTempDir('build-receipt-clone-', async (clone) => {
				execFileSync('git', ['clone', '-q', root, clone]);
				const status = await runHarness(
					['build', 'status', 'testitem', '--json'],
					clone,
					true,
					env
				);
				expect(JSON.parse(status.stdout)).toEqual(recorded);
			});
			expect(JSON.parse((await run('cancel', 'testitem')).stdout).status).toBe('cancelled');
			expect(JSON.parse((await run('continue', 'testitem')).stdout).status).toBe('cancelled');
		}),
	60_000
);

async function expectHaikuLaunch(bin: string, item: string, noteCount: number) {
	const state = JSON.parse(await readFile(join(bin, 'tracker.json'), 'utf8'));
	expect(state.notes_log).toHaveLength(noteCount);
	const addCall = state.calls.find((c: string[]) => c[0] === 'add');
	expect(addCall).toContain('--model');
	expect(addCall).toContain('claude-haiku-5-5:medium');
	expect(addCall).not.toContain('--later');
	expect(state.calls).toContainEqual(['launch', item, '--model', 'claude-haiku-5-5:medium']);
	expect(state.calls.some((c: string[]) => c[0] === 'unlaunch')).toBe(false);
	expect(state.calls.some((c: string[]) => c[0] === 'pick')).toBe(false);
}

async function trackerFixture(root: string) {
	const bin = join(root, 'bin');
	await mkdir(bin);
	await writeFile(
		join(bin, 'tracker'),
		`#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const store = path.join(__dirname,'tracker.json');
const state = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store)) : {notes_log:[],calls:[]};
const args = process.argv.slice(2);
state.calls.push(args);
fs.writeFileSync(store,JSON.stringify(state));
const [action, ,note] = args;
if (action === 'show') console.log(JSON.stringify({ id:'testitem', title:'A single list', project:'harness', notes_log: state.notes_log }));
else if (action === 'list') console.log('[]');
else if (action === 'add') console.log(JSON.stringify({id:'designchild',parent:'testitem',project:'harness',title:args[1]}));
else if (action === 'launch') console.log(JSON.stringify({id:args[1],auto:'launched'}));
else if (action === 'unlaunch' && note === '--never') process.exit(0);
else if (action === 'pick') console.log(JSON.stringify({item_id:args[1],task_type:'design',model:'fable',effort:'high',cli:'claude'}));
else if (action === 'note') {
	state.notes_log.push({text:note}); fs.writeFileSync(store,JSON.stringify(state));
	if (state.notes_log.length===1) process.exit(1);
} else process.exit(2);
`,
		{ mode: 0o755 }
	);
	return bin;
}

test(
	'dry run uses the committed registry and lists ambiguous component names',
	() =>
		withTempRepo(async ({ root, git }) => {
			const registry = join(root, 'specification/units');
			await mkdir(registry, { recursive: true });
			const template = await cardManifest();
			for (const id of ['reports.component.first', 'reports.component.second']) {
				const manifest = { ...template, id, title: 'Shared card' };
				await writeFile(join(registry, id + '.json'), JSON.stringify(manifest));
			}
			git('add', 'specification');
			git('commit', '-qm', 'registry fixture');
			await writeFile(join(registry, 'reports.component.second.json'), 'invalid working copy');
			const args = ['build', 'component', 'Shared card', '--goal', 'Inspect cards', '--dry-run'];
			const ambiguous = await runHarness(args, root, false);
			expect(ambiguous.stderr).toMatch(
				/Ambiguous component name.*reports.component.first.*reports.component.second/
			);
			args[2] = 'reports.component.first';
			const existing = JSON.parse((await runHarness(args, root)).stdout);
			expect(existing.inventory).toMatchObject({
				baseCommit: git('rev-parse', 'HEAD'),
				operation: 'change',
				target: { id: args[2] }
			});
			args[2] = 'New component';
			expect(JSON.parse((await runHarness(args, root)).stdout).inventory.operation).toBe('create');
			expect(git('for-each-ref', '--format=%(refname)', 'refs/heads/build')).toBe('');
		}),
	30_000
);

async function cardManifest() {
	return JSON.parse(
		await readFile(
			new URL(
				'../specification/units/reports.component.explorer-ui-explorer-kit-card.json',
				import.meta.url
			),
			'utf8'
		)
	);
}
