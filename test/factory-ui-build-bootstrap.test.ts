import { createHash } from 'node:crypto';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';
import { executeValidateBuildRequest } from '../output/built-factories/UIBuildFactory/steps/validate-build-request/validate-build-request';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { readBuildReceipt } from '../src/commands/development-tooling/factory-command/factoryRunEffects';
import { runUiCommand } from '../src/commands/development-tooling/factory-command/uiCommandFactory';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';

vi.mock('../src/commands/development-tooling/factory-command/uiBuildReceipt', () => ({
	recordBuild: (_item: string, _mock: boolean, receipt: Record<string, unknown>) => receipt
}));
vi.mock('../src/commands/development-tooling/factory-command/factoryRunRunner', () => ({
	runFactory: vi.fn(async () => ({ status: 'passed' }))
}));

afterEach(() => {
	vi.clearAllMocks();
	vi.unstubAllEnvs();
});

const item = 'ui42';
const branch = 'build/' + item;
const buildName = 'Inbox';
const planDir = 'output/build-plans/Inbox/run-1';
const planPath = planDir + '/plan.json';
const pagePath = 'packages/hub/src/components/Inbox.svelte';
const badgePath = 'packages/reports/src/components/shared/Badge.svelte';

const basePlan = {
	schemaVersion: 1,
	name: buildName,
	dir: planDir,
	run: 'run-1',
	parts: ['heading', 'Badge'],
	sections: [
		{
			id: 'heading',
			title: 'Title',
			content: 'Show the inbox title',
			path: pagePath,
			componentName: 'Inbox',
			sharedDependencies: ['Badge']
		}
	],
	shared: [{ name: 'Badge', kind: 'component', content: 'Show an unread count' }]
};

function writeRepoFile(root: string, rel: string, content: string) {
	const full = join(root, rel);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}

function setupCommittedPlan(
	repo: TemporaryRepo,
	overrides: Record<string, unknown> = {},
	symlinkPlan = false
) {
	const approvedPlan = { ...basePlan, ...overrides };
	const bytes = JSON.stringify(approvedPlan, null, 2) + '\n';
	if (symlinkPlan) {
		mkdirSync(dirname(join(repo.root, planPath)), { recursive: true });
		symlinkSync('elsewhere', join(repo.root, planPath));
	} else {
		writeRepoFile(repo.root, planPath, bytes);
	}
	writeRepoFile(repo.root, badgePath, '<span>Count</span>');
	repo.git('add', '.');
	repo.git('commit', '-qm', 'plan');
	const planCommit = repo.git('rev-parse', 'HEAD');
	const planSha256 = createHash('sha256').update(bytes).digest('hex');
	return { approvedPlan, planCommit, planPath, planSha256 };
}

async function inRepo<T>(root: string, fn: () => Promise<T>): Promise<T> {
	const prev = process.cwd();
	process.chdir(root);
	try {
		return await fn();
	} finally {
		process.chdir(prev);
	}
}

test('bootstraps the initial local live build receipt for a committed validated plan without remote mutations', async () => {
	await withTempRepo(async (repo) => {
		const pin = setupCommittedPlan(repo);
		const remote = join(repo.root, 'origin.git');
		repo.git('init', '-q', '--bare', remote);
		repo.git('remote', 'add', 'origin', remote);
		writeRepoFile(repo.root, 'staged.txt', 'keep staged');
		repo.git('add', 'staged.txt');
		const inputsFile = join(repo.root, 'build-inputs.json');
		writeFileSync(inputsFile, JSON.stringify({ ...pin, target: 'page', mode: 'create' }));

		await inRepo(repo.root, () =>
			runUiCommand('page', buildName, { item, inputs: inputsFile, budgetUsd: '5' })
		);

		expect(repo.git('rev-parse', branch + '^')).toBe(pin.planCommit);
		expect(repo.git('diff', '--name-only', pin.planCommit, branch)).toBe('build.json');
		expect(repo.git('branch', '--show-current')).toBe('main');
		expect(repo.git('rev-parse', 'HEAD')).toBe(pin.planCommit);
		expect(repo.git('diff', '--cached', '--name-only')).toBe('staged.txt');
		expect(repo.git('--git-dir=' + remote, 'for-each-ref')).toBe('');

		const read = readBuildReceipt(repo.root, { item, branch: pin.planCommit });
		expect(read.receipt).toMatchObject({
			item,
			branch,
			requestedBranch: branch,
			name: buildName,
			file: 'build.json',
			status: 'initial',
			mock: false,
			from: pin.planCommit,
			planCommit: pin.planCommit,
			planPath: pin.planPath,
			planSha256: pin.planSha256,
			parts: basePlan.parts,
			target: 'page',
			mode: 'create',
			concurrency: 1,
			resumable: true
		});

		const host = hostOutsideAdapter(repo.root, join(repo.root, 'out'));
		const validated = await executeValidateBuildRequest(
			{
				name: buildName,
				from: pin.planCommit,
				parts: basePlan.parts,
				target: 'page',
				concurrency: 1,
				mode: 'create',
				item,
				mock: false
			},
			{ receipt: (action, req) => host('receipt', action, req) }
		);
		expect(validated['validated-request']).toMatchObject({
			item,
			from: pin.planCommit,
			receiptStatus: 'initial',
			resumable: true
		});
		expect(runFactory).toHaveBeenCalledExactlyOnceWith(
			'UIBuildFactory',
			expect.objectContaining({
				mock: false,
				inputs: expect.objectContaining({
					item,
					from: pin.planCommit,
					parts: basePlan.parts,
					planCommit: pin.planCommit
				})
			})
		);
	});
});

test('refuses invalid, tampered or symlinked plans before creating any branch or invoking runFactory', async () => {
	await withTempRepo(async (repo) => {
		const pin = setupCommittedPlan(repo);
		for (const patch of [
			{ planSha256: '0'.repeat(64) },
			{ planCommit: 'HEAD' },
			{ approvedPlan: { ...pin.approvedPlan, shared: [] } },
			{ parts: ['heading'] },
			{ from: 'main' },
			{ target: 'production-web' },
			{ concurrency: 0 }
		]) {
			const inputsFile = join(repo.root, 'bad-inputs.json');
			writeFileSync(inputsFile, JSON.stringify({ ...pin, ...patch }));
			await expect(
				inRepo(repo.root, () =>
					runUiCommand('page', buildName, { item, inputs: inputsFile, budgetUsd: '5' })
				)
			).rejects.toMatchObject({ code: 'INVALID_BUILD_REQUEST' });
		}
		expect(repo.git('branch', '--list', branch)).toBe('');
		expect(runFactory).not.toHaveBeenCalled();
	});

	await withTempRepo(async (repo) => {
		const pin = setupCommittedPlan(repo, {}, true);
		const inputsFile = join(repo.root, 'symlink-inputs.json');
		writeFileSync(inputsFile, JSON.stringify(pin));
		await expect(
			inRepo(repo.root, () =>
				runUiCommand('page', buildName, { item, inputs: inputsFile, budgetUsd: '5' })
			)
		).rejects.toMatchObject({ code: 'INVALID_BUILD_REQUEST' });
		expect(repo.git('branch', '--list', branch)).toBe('');
		expect(runFactory).not.toHaveBeenCalled();
	});

	await withTempRepo(async (repo) => {
		const pin = setupCommittedPlan(repo, {
			sections: [{ ...basePlan.sections[0], path: '../Evil.svelte' }]
		});
		const inputsFile = join(repo.root, 'unsafe-path.json');
		writeFileSync(inputsFile, JSON.stringify(pin));
		await expect(
			inRepo(repo.root, () =>
				runUiCommand('page', buildName, { item, inputs: inputsFile, budgetUsd: '5' })
			)
		).rejects.toMatchObject({ code: 'INVALID_BUILD_REQUEST' });
		expect(repo.git('branch', '--list', branch)).toBe('');
		expect(runFactory).not.toHaveBeenCalled();
	});
});

test('never overwrites an existing build branch and never bootstraps for resume or mock runs', async () => {
	await withTempRepo(async (repo) => {
		const pin = setupCommittedPlan(repo);
		const inputsFile = join(repo.root, 'inputs.json');
		writeFileSync(inputsFile, JSON.stringify(pin));

		// Resume mode with no local branch must not bootstrap.
		await inRepo(repo.root, () =>
			runUiCommand('page', buildName, { item, inputs: inputsFile, mode: 'resume' })
		);
		expect(repo.git('branch', '--list', branch)).toBe('');
		expect(() => readBuildReceipt(repo.root, { item, branch: pin.planCommit })).toThrow();

		// Mock mode must not bootstrap.
		await inRepo(repo.root, () =>
			runUiCommand('page', buildName, { item, inputs: inputsFile, mock: true })
		);
		expect(repo.git('branch', '--list', branch)).toBe('');

		// Occupied local branch without build.json is preserved untouched and still fails receipt:read.
		repo.git('branch', branch);
		const beforeTip = repo.git('rev-parse', branch);
		await inRepo(repo.root, () =>
			runUiCommand('page', buildName, { item, inputs: inputsFile, mode: 'create' })
		);
		expect(repo.git('rev-parse', branch)).toBe(beforeTip);
		expect(() => readBuildReceipt(repo.root, { item, branch: pin.planCommit })).toThrow();
	});
});
