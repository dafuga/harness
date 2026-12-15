import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { readBuildReceipt } from '../src/commands/development-tooling/factory-command/factoryRunEffects';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	hostOutsideAdapter,
	unwiredOutsideActions
} from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';

const item = 'UI-1042';
const branch = 'build/' + item;
const receipt = {
	item,
	branch,
	from: 'main',
	file: 'build.json',
	status: 'initial',
	mock: false,
	parts: ['card']
};

function commitReceipt(repo: TemporaryRepo, content: string) {
	writeFileSync(join(repo.root, 'build.json'), content);
	repo.git('add', '--', 'build.json');
	repo.git('commit', '-qm', 'fixture');
}

function outside(root: string) {
	return hostOutsideAdapter(root, join(root, 'out'));
}

test('receipt read refuses a missing build branch even when main contains build.json', async () => {
	await withTempRepo(async (repo) => {
		commitReceipt(repo, JSON.stringify(receipt));
		await expect(
			outside(repo.root)('receipt', 'read', { item, branch: 'main' })
		).rejects.toMatchObject({ code: 'RECEIPT_NOT_FOUND' });
	});
});

test('read uses only the exact local build branch and returns the committed state unchanged', async () => {
	await withTempRepo(async (repo) => {
		commitReceipt(repo, '{}');
		repo.git('switch', '-qc', branch);
		const cancelled = { ...receipt, status: 'cancelled', resumable: false };
		commitReceipt(repo, JSON.stringify(cancelled));
		repo.git('switch', '-q', 'main');
		writeFileSync(join(repo.root, 'build.json'), 'uncommitted');
		const host = outside(repo.root);
		for (const request of [{ item }, { item, branch }, { item, branch: 'main' }]) {
			await expect(host('receipt', 'read', request)).resolves.toEqual({
				ok: true,
				receipt: cancelled
			});
		}
		await expect(host('receipt', 'read', { item, branch: 'build/other' })).rejects.toMatchObject({
			code: 'RECEIPT_NOT_FOUND'
		});
		expect(repo.git('branch', '--show-current')).toBe('main');
		expect(readFileSync(join(repo.root, 'build.json'), 'utf8')).toBe('uncommitted');
	});
});

test.each([
	['broken JSON', '{'],
	['wrong item', JSON.stringify({ ...receipt, item: 'other' })],
	['wrong branch', JSON.stringify({ ...receipt, branch: 'main' })],
	['mock receipt', JSON.stringify({ ...receipt, mock: true })],
	['unmarked receipt', JSON.stringify({ ...receipt, mock: undefined })],
	['missing status', JSON.stringify({ ...receipt, status: undefined })],
	['unrecognized status', JSON.stringify({ ...receipt, status: 'surprise' })]
])('refuses %s on the right branch', async (_, content) => {
	await withTempRepo(async (repo) => {
		repo.git('switch', '-qc', branch);
		commitReceipt(repo, content);
		await expect(outside(repo.root)('receipt', 'read', { item })).rejects.toMatchObject({
			code: 'RECEIPT_NOT_FOUND'
		});
	});
});

test.each([false, 'false', null])(
	'refuses to resume an active receipt marked %j',
	async (resumable) => {
		await withTempRepo(async (repo) => {
			repo.git('switch', '-qc', branch);
			commitReceipt(repo, JSON.stringify({ ...receipt, status: 'continue', resumable }));
			await expect(outside(repo.root)('receipt', 'read', { item })).rejects.toMatchObject({
				code: 'INVALID_BUILD_REQUEST'
			});
		});
	}
);

test('refuses a link even when its stored target text is a plausible receipt', async () => {
	await withTempRepo(async (repo) => {
		repo.git('switch', '-qc', branch);
		symlinkSync(JSON.stringify(receipt), join(repo.root, 'build.json'));
		repo.git('add', '--', 'build.json');
		repo.git('commit', '-qm', 'link');
		await expect(outside(repo.root)('receipt', 'read', { item })).rejects.toMatchObject({
			code: 'RECEIPT_NOT_FOUND'
		});
	});
});

test('refuses invalid item references before looking up a branch', async () => {
	await withTempRepo(async ({ root }) => {
		for (const bad of [undefined, '../main', 'x:build.json', '--help', 'feature/name', {}]) {
			await expect(outside(root)('receipt', 'read', { item: bad })).rejects.toMatchObject({
				code: 'E_BAD_ACTION_REQUEST'
			});
		}
	});
});

const boundActions = [
	'module-tests:invoke',
	'part-tester:run',
	'registry:update',
	'test-factory:invoke'
];
test.each([
	...boundActions,
	'receipt:write',
	'registry:settle-parts',
	'registry:settle',
	'test:run-part-tester',
	'judge:prepare',
	'factory:run-module-unit-tests',
	'factory:run-test-factory'
])('%s cannot certify work from an unbound request', async (key) => {
	await withTempRepo(async ({ root, git }) => {
		const [family, action] = key.split(':');
		const host = outside(root);
		for (const request of [
			{},
			{
				item,
				branch,
				receipt,
				part: 'card',
				parts: ['card'],
				target: 'dev',
				targets: ['dev'],
				plan: { parts: ['card'] }
			}
		]) {
			await expect(host(family, action, request)).rejects.toMatchObject({
				code: 'E_ACTION_NOT_WIRED'
			});
		}
		expect(unwiredOutsideActions([key])).toEqual(boundActions.includes(key) ? [] : [key]);
		expect(git('status', '--porcelain')).toBe('');
	});
});

const approvedPlan = {
	schemaVersion: 1,
	name: 'Card',
	parts: ['card'],
	shared: [],
	sections: [{ id: 'card', path: 'src/Card.svelte', content: 'Card' }]
};

test('only live pinned UI builds initialize a branch and never replace an existing receipt', async () => {
	await withTempRepo(async (repo) => {
		const { root, git } = repo;
		const bytes = JSON.stringify(approvedPlan);
		const planPath = 'plan/plan.json';
		mkdirSync(join(root, 'plan'));
		writeFileSync(join(root, planPath), bytes);
		git('add', planPath);
		git('commit', '-qm', 'plan');
		const planCommit = git('rev-parse', 'HEAD');
		writeFileSync(join(root, 'other'), 'staged');
		git('add', 'other');
		const req = {
			approvedPlan,
			planPath,
			planCommit,
			item,
			planSha256: createHash('sha256').update(bytes).digest('hex'),
			receipt: { ...receipt, from: planCommit, name: 'Card', mode: 'create', target: 'component' }
		};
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
