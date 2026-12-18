import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { liveActionShape } from '../src/commands/development-tooling/factory-command/factoryActionShapes';
import {
	hostOutsideAdapter,
	unwiredOutsideActions
} from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { resolveMuseBinary } from '../src/commands/development-tooling/factory-command/factoryRunMuse';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import { inferOutputSchema } from '../src/commands/development-tooling/factory-command/factoryRunOutputSchema';
import { createTempDirectory } from './support/temporary';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

it('writes fs requests under the run files and refuses a write without content', async () => {
	const out = await createTempDirectory('factory-run-adapters-');
	dirs.push(out);
	const outside = hostOutsideAdapter(out, out);
	const started = performance.now();
	const done = await outside('fs', 'write-sheet', {
		path: 'sheet.png',
		content: Buffer.from('png').toString('base64'),
		encoding: 'base64'
	});
	expect(performance.now() - started).toBeLessThan(1000);
	expect(done).toEqual({ ok: true, path: join(out, 'files', 'sheet.png') });
	expect(readFileSync(join(out, 'files', 'sheet.png'), 'utf8')).toBe('png');
	await expect(
		outside('fs', 'write-sheet', { path: 'sheet.png', data: 'cG5n', encoding: 'base64' })
	).rejects.toMatchObject({ code: 'E_BAD_ACTION_REQUEST' });
	await expect(
		outside('fs', 'write-sheet', { path: '../escape.txt', content: 'x' })
	).rejects.toMatchObject({ code: 'E_PATH_OUTSIDE' });
});

it('wires colon-less factory permission families to their live host adapters', async () => {
	const out = await createTempDirectory('factory-run-adapters-alias-');
	dirs.push(out);
	const outside = hostOutsideAdapter(out, out);
	const wrote = await outside('write-plan-files', 'write', { path: 'plan.txt', content: 'ok' });
	expect(wrote).toEqual({ ok: true, path: join(out, 'files', 'plan.txt') });
	const read = await outside('read-design', 'read', { path: 'files/plan.txt' });
	expect(read).toEqual({ content: 'ok' });
	await expect(
		outside('review-ref-push', 'push', { ref: 'refs/harness/build-plans/abc' })
	).rejects.toMatchObject({ code: 'E_BAD_ACTION_REQUEST' });
	const wroteTest = await outside('write-test-artifacts', 'write', {
		path: 'result.json',
		content: '{"ok":true}'
	});
	expect(wroteTest).toEqual({ ok: true, path: join(out, 'files', 'result.json') });
	const readTest = await outside('read-target-files', 'read', { path: 'files/result.json' });
	expect(readTest).toEqual({ content: '{"ok":true}' });
	const baseline = await outside('run-baseline-command', 'run', { command: 'printf ok' });
	expect(baseline).toEqual({ ok: true, stdout: 'ok' });
	expect(liveActionShape('read-target-files:read')).toEqual({
		takes: ['path'],
		returns: ['content']
	});
	expect(liveActionShape('write-test-artifacts:write')).toEqual({
		takes: ['path', 'content', 'encoding?'],
		returns: ['ok', 'path']
	});
	expect(liveActionShape('run-baseline-command:run')).toEqual({
		takes: ['command', 'cwd?'],
		returns: ['ok', 'stdout']
	});
});

it('runs UiDesign actions only within the design workspace and preserves approval boundaries', async () => {
	const out = await createTempDirectory('factory-run-adapters-design-');
	dirs.push(out);
	const outside = hostOutsideAdapter(join(out, 'files'), out);
	const spec = readRunSpec(process.cwd(), 'UiDesign');
	const actions = spec.steps.flatMap((step) => step.outsideActions ?? []);
	expect(unwiredOutsideActions([...actions, 'repo:delete', 'model:unknown'])).toEqual([
		'repo:delete',
		'model:unknown'
	]);
	for (const action of actions.filter((name) => !name.startsWith('model:'))) {
		expect(liveActionShape(action), action).toBeDefined();
	}
	const path = 'designs/Inbox/phone.html';
	await outside('repo', 'write-designs', { path, content: 'Inbox' });
	await expect(outside('repo', 'read-design-inputs', { path })).resolves.toEqual({
		content: 'Inbox'
	});
	for (const invalid of [
		'../other',
		'designs/Inbox/../../outside',
		'designs/Inbox/approved.json'
	]) {
		await expect(
			outside('repo', 'write-designs', { path: invalid, content: 'bad' })
		).rejects.toMatchObject({ code: 'E_PATH_OUTSIDE' });
	}
	await expect(
		outside('repo', 'read-design-inputs', { path: 'package.json' })
	).rejects.toMatchObject({ code: 'E_PATH_OUTSIDE' });
	await expect(outside('git', 'commit-approved', { paths: [path] })).rejects.toMatchObject({
		code: 'E_PATH_OUTSIDE'
	});
	await expect(outside('tracker', 'request-review', {})).rejects.toMatchObject({
		code: 'E_NO_TRACKER_ITEM'
	});
	await expect(outside('tracker', 'read-approval', {})).rejects.toMatchObject({
		code: 'E_NO_TRACKER_ITEM'
	});
});

it('wires colon-qualified UIBuildFactory actions in shapes and host adapters', async () => {
	const out = await createTempDirectory('factory-run-adapters-uibuild-');
	dirs.push(out);
	const outside = hostOutsideAdapter(out, out);
	for (const action of [
		'git:push',
		'tracker:check',
		'tracker:add',
		'tracker:claim',
		'tracker:note',
		'inventory:run',
		'plan:verify',
		'registry:read',
		'registry:push',
		'ssh:dcnuc3',
		'budget:check',
		'tester:run',
		'task:add',
		'spend:reserve'
	]) {
		expect(liveActionShape(action)).toBeDefined();
	}
	expect(await outside('plan', 'verify', { planId: 'p1' })).toEqual({ ok: true, approved: true });
	expect(await outside('inventory', 'run', { name: 'Home' })).toEqual({ ok: true, items: [] });
	expect(await outside('registry', 'read', { ref: 'refs/harness/build' })).toEqual({
		ok: true,
		entries: []
	});
	expect(await outside('budget', 'check', { amountUsd: 1 })).toEqual({
		ok: true,
		affordable: true
	});
	expect(await outside('tester', 'run', { command: 'echo pass' })).toMatchObject({
		ok: true,
		passed: true,
		stdout: 'pass',
		exitCode: 0
	});
	expect(await outside('tester', 'run', { command: 'exit 1' })).toMatchObject({
		ok: true,
		passed: false,
		exitCode: 1
	});
	expect(await outside('spend', 'reserve', { amountUsd: 0.25 })).toEqual({
		ok: true,
		reservedUsd: 0.25
	});
});

it('keeps UI model requests aligned with the declared plan and build inputs', async () => {
	const label = 'plan-sections output: page main sections';
	const sections = [{ id: 'one', title: 'Account', content: 'Open the profile' }];
	const facts = {
		'DOM element inventory': ['profile'],
		'infer-data output': 'user',
		'artboard context': 'Profile',
		'rework feedback': 'Show name',
		unrelated: 'A'.repeat(50000)
	};
	const run = async (name: string, id: string, sample: Record<string, string>) => {
		const spec = readRunSpec(process.cwd(), name);
		const step = spec.steps.find((s) => s.id === id)!;
		const call = paidStepModel(
			{
				spec,
				ledger: runLedger(spec),
				tally: { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] },
				caller: async ({ model, prompt, schema }) => {
					if (id === 'plan-sections') {
						expect.soft(prompt).toContain('Show name');
						expect.soft(prompt.length).toBeLessThan(2000);
						expect.soft(schema.safeParse({ field0: 'legacy prose' }).success).toBe(false);
						expect.soft(schema.safeParse({ field0: [] }).success).toBe(false);
						return { model, costUsd: 0, data: { field0: sections } };
					}
					expect(prompt).toContain('every judge row');
					expect(prompt).not.toContain('Code one UI part');
					return { model, costUsd: 0, data: { 'ui-part-code': 'module' } };
				}
			},
			step,
			{ model: 'claude-haiku-5-5', effort: 'max' },
			sample
		);
		return call({
			prompt: id === 'code-part' ? 'Code one UI part' : 'Plan sections',
			facts:
				id === 'code-part' ? { 'judge-rows': [{ part: 'shell' }, { part: 'settings' }] } : facts
		});
	};
	await expect(run('UIPlanFactory', 'plan-sections', { [label]: 'legacy prose' })).resolves.toEqual(
		{ [label]: sections }
	);
	await run('UIBuildFactory', 'code-part', { 'ui-part-code': 'one part' });
});

it('resolves muse from PATH first, then falls back to ~/.local/bin/muse', async () => {
	const dir = await createTempDirectory('factory-run-muse-bin-');
	dirs.push(dir);
	const pathDir = join(dir, 'path-bin');
	const localBin = join(dir, 'home', '.local', 'bin');
	mkdirSync(pathDir, { recursive: true });
	mkdirSync(localBin, { recursive: true });
	expect(resolveMuseBinary(pathDir, join(dir, 'home'))).toBe('muse');
	const localMuse = join(localBin, 'muse');
	writeFileSync(localMuse, '#!/bin/sh\n');
	expect(resolveMuseBinary(pathDir, join(dir, 'home'))).toBe(localMuse);
	const pathMuse = join(pathDir, 'muse');
	writeFileSync(pathMuse, '#!/bin/sh\n');
	expect(resolveMuseBinary(pathDir, join(dir, 'home'))).toBe(pathMuse);
});

it('treats heterogeneous array fields like ai vs code steps as optional in inferred schemas', () => {
	const sample = [
		{ id: 'draft', kind: 'ai', ai: { model: 'muse-ember-1.1' } },
		{ id: 'save', kind: 'code' }
	];
	const schema = inferOutputSchema(sample, 'factory.steps', new Set());
	expect(schema.safeParse([{ id: 'read', kind: 'code' }]).success).toBe(true);
	expect(
		schema.safeParse([{ id: 'draw', kind: 'ai', ai: { model: 'muse-ember-1.1' } }]).success
	).toBe(true);
	expect(schema.safeParse([{ kind: 'code' }]).success).toBe(false);
});
