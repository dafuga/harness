import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { readBuildReceipt } from '../src/commands/development-tooling/factory-command/factoryRunEffects';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';

const item = 'UI-1042';
const branch = 'build/' + item;
const baseReceipt = {
	item,
	branch,
	from: 'main',
	file: 'build.json',
	status: 'initial',
	mock: false,
	parts: ['card']
};

const approvedPlan = {
	schemaVersion: 1,
	name: 'Card',
	parts: ['card'],
	shared: [],
	sections: [{ id: 'card', path: 'src/Card.svelte', content: 'Card' }]
};

function setupPinnedRepo({ root, git }: TemporaryRepo) {
	const bytes = JSON.stringify(approvedPlan);
	const planPath = 'plan/plan.json';
	mkdirSync(join(root, 'plan'));
	writeFileSync(join(root, planPath), bytes);
	git('add', planPath);
	git('commit', '-qm', 'plan');
	const planCommit = git('rev-parse', 'HEAD');
	writeFileSync(join(root, 'other'), 'staged');
	git('add', 'other');
	writeFileSync(join(root, 'factory.json'), JSON.stringify({ name: 'UIBuildFactory', steps: [] }));
	const req = {
		approvedPlan,
		planPath,
		planCommit,
		item,
		planSha256: createHash('sha256').update(bytes).digest('hex'),
		receipt: { ...baseReceipt, from: planCommit, name: 'Card', mode: 'create', target: 'component' }
	};
	return {
		req,
		options: {
			root,
			uiProjectRoot: root,
			planPath: 'factory.json',
			outDir: join(root, 'out'),
			inputs: { ...req, ...req.receipt },
			env: {}
		}
	};
}

test('only live pinned UI builds initialize a branch and never replace an existing receipt', async () => {
	await withTempRepo(async (repo) => {
		const { root, git } = repo;
		const { req, options } = setupPinnedRepo(repo);
		await runFactory('UIBuildFactory', { ...options, mock: true });
		expect(git('branch', '--list', branch)).toBe('');
		await expect(
			runFactory('UIBuildFactory', {
				...options,
				inputs: { ...options.inputs, planSha256: '0'.repeat(64) }
			})
		).rejects.toMatchObject({ code: 'INVALID_BUILD_REQUEST' });
		expect(git('branch', '--list', branch)).toBe('');
		await runFactory('UIBuildFactory', options);
		const commit = git('rev-parse', branch);
		expect(git('rev-parse', branch + '^')).toBe(req.planCommit);
		expect(readBuildReceipt(root, req).receipt).toMatchObject(req.receipt);
		await runFactory('UIBuildFactory', options);
		expect(git('rev-parse', branch)).toBe(commit);
		expect(git('diff', '--cached', '--name-only')).toBe('other');
	});
});
