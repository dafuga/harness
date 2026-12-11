import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { liveActionShape } from '../src/commands/development-tooling/factory-command/factoryActionShapes';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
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
	const pushed = await outside('review-ref-push', 'push', { ref: 'refs/harness/build-plans/abc' });
	expect(pushed).toEqual({ ok: true, ref: 'refs/harness/build-plans/abc' });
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
