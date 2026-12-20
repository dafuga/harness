import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as runner from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';
import { runUiCommand } from '../../../src/commands/development-tooling/factory-command/uiCommandFactory';
import { afterEach, expect, test, vi } from 'vitest';
import { withTempRepo } from '../../support/temporary';

afterEach(() => {
	vi.unstubAllEnvs();
});

test('component target preparation uses the command identity and committed plan pins', async () => {
	vi.stubEnv('HARNESS_BUILD_MOCK', '0');
	await withTempRepo(async ({ root, git }) => {
		const name = 'ListRow';
		const item = 'UI-1042';
		const parts = [name];
		const path = 'src/ListRow.svelte';
		const approvedPlan = {
			schemaVersion: 1,
			name,
			item,
			parts,
			sections: [],
			shared: [{ name, path, content: 'Display a list row' }]
		};
		const planPath = 'plan.json';
		const bytes = JSON.stringify(approvedPlan);
		writeFileSync(root + '/' + planPath, bytes);
		git('add', planPath);
		git('commit', '-qm', 'plan');
		const planCommit = git('rev-parse', 'HEAD');
		const planSha256 = createHash('sha256').update(bytes).digest('hex');
		const inputs = root + '/pins.json';
		writeFileSync(inputs, JSON.stringify({ planPath, planCommit, planSha256, approvedPlan }));
		const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
		const run = vi.spyOn(runner, 'runFactory').mockImplementationOnce(async (_, options) => {
			const from = options.inputs?.from;
			const plan = { item, name, parts, branch: 'build/' + item, from, target: 'component' };
			const action = { targets: ['component'], plan };
			const prepare = options.outsideAdapter!;
			const result = await prepare('target', 'prepare', action);
			expect(result.prepared).toEqual([expect.objectContaining({ path, planSha256 })]);
			for (const mismatch of [{ from: 'HEAD' }, { item: 'other' }, { name: 'Other' }]) {
				const changed = { ...action, plan: { ...plan, ...mismatch } };
				await expect(prepare('target', 'prepare', changed)).rejects.toMatchObject({
					code: 'INVALID_BUILD_REQUEST'
				});
			}
			throw Error('Stopped after verified targets');
		});
		try {
			await expect(
				runUiCommand('component', name, { item, parts, inputs, publish: false })
			).rejects.toThrow('Stopped after verified targets');
		} finally {
			run.mockRestore();
			cwd.mockRestore();
		}
	});
});
