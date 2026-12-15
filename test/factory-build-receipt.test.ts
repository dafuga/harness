import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';
import { readBuildReceipt } from '../src/commands/development-tooling/factory-command/factoryRunEffects';
import {
	readBuildReceiptAtTip as read,
	writeBuildReceipt as write
} from '../src/commands/development-tooling/factory-command/factoryBuildReceipt';

const item = 'r202';
const branch = 'build/' + item;
const name = 'Widget';
const parts = ['header', 'footer'];
const planPath = 'run/files/output/build-plans/widget/run-1/plan.json';
const approvedPlan = {
	schemaVersion: 1,
	name,
	run: 'run-1',
	dir: dirname(planPath),
	parts,
	sections: parts.map((id) => ({ id, title: id, content: id, path: `src/${id}.svelte` })),
	shared: [],
	changeFit: [],
	dataNeeds: [],
	changePlan: []
};
const json = JSON.stringify(approvedPlan, null, 2) + '\n';
const planSha256 = createHash('sha256').update(json).digest('hex');
const receipt = {
	item,
	branch,
	requestedBranch: branch,
	name,
	file: 'build.json',
	status: 'initial',
	mock: false,
	target: 'component',
	mode: 'create',
	parts,
	concurrency: 1,
	resumable: true
};
function prepare({ root, git }: TemporaryRepo, symlink = false) {
	const path = join(root, planPath);
	mkdirSync(dirname(path), { recursive: true });
	if (symlink) symlinkSync('elsewhere', path);
	else writeFileSync(path, json);
	git('add', planPath);
	git('commit', '-qm', 'plan');
	const planCommit = git('rev-parse', 'HEAD');
	writeFileSync(join(root, 'other'), 'staged');
	git('add', 'other');
	const plan = { approvedPlan, planSha256, planPath, planCommit };
	return { item, branch, buildName: name, ...plan, receipt: { ...receipt, from: planCommit } };
}
function origin({ root, git }: TemporaryRepo) {
	const remote = join(root, 'origin.git');
	git('init', '-q', '--bare', remote);
	git('remote', 'add', 'origin', remote);
	const publish = (commit: string) => {
		const localOnly = ['-c', 'protocol.allow=never', '-c', 'protocol.file.allow=always'];
		git(...localOnly, 'push', '-q', 'origin', commit + ':refs/heads/' + branch);
		expect(git('--git-dir=' + remote, 'rev-parse', 'refs/heads/' + branch)).toBe(commit);
	};
	return { remote, publish };
}
async function bootstrap({ root, git }: TemporaryRepo, req: ReturnType<typeof prepare>) {
	const result = await write(root, req);
	expect(result).toMatchObject({
		ok: true,
		branch,
		receipt: { ...req.receipt, planPath, planSha256, planCommit: req.planCommit }
	});
	expect(git('rev-parse', branch)).toBe(result.commit);
	expect(git('rev-parse', branch + '^')).toBe(req.planCommit);
	expect(git('diff', '--name-only', req.planCommit, branch)).toBe('build.json');
	expect(readBuildReceipt(root, req).receipt).toEqual(result.receipt);
	expect(read(root, { ...req, resume: true })).toMatchObject({
		commit: result.commit,
		receipt: { ...result.receipt, commit: result.commit }
	});
	expect(() => read(root, { ...req, planSha256: '0'.repeat(64) })).toThrow();
	await expect(write(root, req)).rejects.toThrow();
	return result;
}
test('writeBuildReceipt creates one isolated commit, reads it back and completes only above the exact wave', () =>
	withTempRepo(async (repo) => {
		const { root, git } = repo;
		const req = prepare(repo);
		expect(() => readBuildReceipt(root, req)).toThrow();
		const result = await bootstrap(repo, req);
		const { remote, publish } = origin(repo);
		publish(result.commit);
		const tree = git('rev-parse', branch + '^{tree}');
		const wave = git('commit-tree', tree, '-p', result.commit, '-m', 'wave');
		git('update-ref', 'refs/heads/' + branch, wave, result.commit);
		publish(wave);
		expect(read(root, req)).toMatchObject({ receipt: { commit: wave } });
		const finish = {
			...req,
			expectedCommit: wave,
			receipt: {
				...result.receipt,
				waveCommit: wave,
				status: 'completed',
				resumable: false,
				testFactoryPassed: true
			}
		};
		await expect(write(root, { ...finish, expectedCommit: result.commit })).rejects.toThrow();
		await expect(
			write(root, { ...finish, receipt: { ...finish.receipt, testFactoryPassed: false } })
		).rejects.toThrow();
		expect(git('rev-parse', branch)).toBe(wave);
		const done = await write(root, finish);
		publish(done.commit);
		expect(JSON.parse(git('--git-dir=' + remote, 'show', branch + ':build.json'))).toEqual(
			done.receipt
		);
		expect(git('rev-parse', branch + '^')).toBe(wave);
		expect(readBuildReceipt(root, req).receipt).toEqual(done.receipt);
		expect(done.receipt).toMatchObject({ status: 'completed', resumable: false });
		await expect(write(root, { ...finish, expectedCommit: done.commit })).rejects.toThrow();
		expect(git('branch', '--show-current')).toBe('main');
		expect(git('rev-parse', 'HEAD')).toBe(req.planCommit);
		expect(git('diff', '--cached', '--name-only')).toBe('other');
	}));
test('rejects missing or inconsistent command evidence, branch injection and fabricated state', () =>
	withTempRepo(async (repo) => {
		const req = prepare(repo);
		for (const patch of [
			{ approvedPlan: undefined, approved: true },
			{ approvedPlan: { ...approvedPlan, run: 'run-2' } },
			{ planCommit: 'HEAD' },
			{ planPath: '../plan.json' },
			{ planSha256: '0'.repeat(64) },
			{ item: 'foreign' },
			{ buildName: 'Other' },
			{ branch: 'main' },
			{ ref: 'main' },
			{ remote: 'elsewhere' },
			...[
				{ item: 'foreign' },
				{ branch: 'build/other' },
				{ file: 'other' },
				{ from: 'main' },
				{ mock: true },
				{ status: 'running' },
				{ name: 'Other' },
				{ parts: ['footer'] },
				{ pushed: true }
			].map((fields) => ({ receipt: { ...req.receipt, ...fields } }))
		])
			await expect(write(repo.root, { ...req, ...patch })).rejects.toThrow();
		expect(repo.git('branch', '--list', branch)).toBe('');
	}));
test('refuses symlink plan, occupied branch and absent resume receipt', async () => {
	await withTempRepo(async (repo) => {
		await expect(write(repo.root, prepare(repo, true))).rejects.toThrow();
	});
	await withTempRepo(async (repo) => {
		const req = prepare(repo);
		repo.git('branch', branch);
		await expect(write(repo.root, req)).rejects.toThrow();
		expect(() => readBuildReceipt(repo.root, req)).toThrow();
		expect(repo.git('rev-parse', branch)).toBe(req.planCommit);
	});
});

test('refuses to finish while another checkout has the build branch or a newer tip wins', () =>
	withTempRepo(async (repo) => {
		const { root, git } = repo;
		const req = prepare(repo);
		const initial = await write(root, req);
		const wave = git(
			'commit-tree',
			git('rev-parse', branch + '^{tree}'),
			'-p',
			initial.commit,
			'-m',
			'verified wave'
		);
		git('update-ref', 'refs/heads/' + branch, wave, initial.commit);
		const finish = {
			...req,
			expectedCommit: wave,
			receipt: {
				...initial.receipt,
				waveCommit: wave,
				status: 'completed',
				resumable: false,
				testFactoryPassed: true
			}
		};
		git('switch', '-q', branch);
		await expect(write(root, finish)).rejects.toThrow();
		git('switch', '-q', 'main');
		const next = git(
			'commit-tree',
			git('rev-parse', branch + '^{tree}'),
			'-p',
			wave,
			'-m',
			'newer wave'
		);
		git('update-ref', 'refs/heads/' + branch, next, wave);
		await expect(write(root, finish)).rejects.toThrow();
		expect(git('rev-parse', branch)).toBe(next);
	}));

test('only live pinned UI builds initialize a branch and never replace an existing receipt', async () => {
	await withTempRepo(async (repo) => {
		const { root, git } = repo;
		const req = prepare(repo);
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({ name: 'UIBuildFactory', steps: [] })
		);
		const options = {
			root,
			uiProjectRoot: root,
			planPath: 'factory.json',
			outDir: join(root, 'out'),
			inputs: { ...req, ...req.receipt },
			env: {}
		};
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
