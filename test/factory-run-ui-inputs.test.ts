import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Command } from 'commander';
import { expect, test, vi } from 'vitest';
import { registerFactoryRun } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import { withTempDir } from './support/temporary';

const run = vi.hoisted(() =>
	vi.fn(async (_name: string, _opts: Record<string, unknown>) => ({ status: 'passed' }))
);
vi.mock('../src/commands/development-tooling/factory-command/factoryRunRunner', () => ({
	runFactory: run
}));

async function execute(args: string[]) {
	vi.stubEnv('HARNESS_BUILD_MOCK', undefined);
	const build = new Command();
	registerFactoryRun(build);
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	try {
		await build.parseAsync(['run-factory', 'UIBuildFactory', '--out', 'out', '--json', ...args], {
			from: 'user'
		});
		return run.mock.calls.at(-1)?.[1];
	} finally {
		log.mockRestore();
		vi.unstubAllEnvs();
	}
}

test('merges UI pin defaults without overriding explicit choices or silently preparing a branch', () =>
	withTempDir('ui-inputs-', async (root) => {
		const inputs = join(root, 'pin.json');
		const data = {
			approvedPlan: { name: 'Card' },
			from: 'base',
			parts: ['card'],
			target: 'component',
			mode: 'create',
			planCommit: 'base',
			planPath: 'plan/plan.json',
			planSha256: 'digest'
		};
		writeFileSync(inputs, JSON.stringify(data));
		const args = ['--inputs', inputs, '--tracker-item', 'example', '--input', 'concurrency=2'];
		const plain = await execute(args);
		expect(plain?.uiProjectRoot).toBeUndefined();
		expect(plain?.inputs).toMatchObject({ name: 'Card', item: 'example', concurrency: 2 });
		const prepared = await execute([...args, '--prepare-ui-branch']);
		expect(prepared?.uiProjectRoot).toBe(process.cwd());
		expect(prepared?.inputs).toMatchObject({ ...data, item: 'example', name: 'Card' });
		await expect(execute([...args, '--input', 'name=Other'])).rejects.toMatchObject({
			code: 'E_INPUT_CONFLICT'
		});
	}));

test('reports missing pin fields together and leaves unpinned mock runs available', async () => {
	await expect(execute(['--prepare-ui-branch'])).rejects.toMatchObject({
		code: 'E_MISSING_BUILD_INPUTS',
		missingInputs: expect.arrayContaining([
			'name',
			'item',
			'planCommit',
			'planPath',
			'planSha256',
			'approvedPlan'
		])
	});
	const mock = await execute(['--prepare-ui-branch', '--mock']);
	expect(mock?.mock).toBe(true);
	expect(mock?.uiProjectRoot).toBeUndefined();
});
