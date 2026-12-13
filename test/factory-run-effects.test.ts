import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { EXTENDED_HANDLERS } from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import {
	hostOutsideAdapter,
	unwiredOutsideActions
} from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { prepareUiTargets } from '../src/commands/development-tooling/factory-command/factoryRunUiTargets';
import { hasLocalBuildBranch } from '../src/commands/development-tooling/factory-command/factoryRunEffects';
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

test.each([
	'receipt:write',
	'registry:settle-parts',
	'registry:settle',
	'test:run-part-tester',
	'judge:prepare',
	'factory:run-module-unit-tests',
	'factory:run-test-factory'
])('%s cannot certify work without an implementation', async (key) => {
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
		expect(unwiredOutsideActions([key])).toEqual([key]);
		expect(git('status', '--porcelain')).toBe('');
	});
});

test('module-tests:invoke is wired but refuses direct calls without runner proof', async () => {
	await withTempRepo(async ({ root, git }) => {
		const host = outside(root);
		for (const request of [{}, { part: 'card' }, { item, part: 'card', parts: ['card'] }]) {
			await expect(host('module-tests', 'invoke', request)).rejects.toMatchObject({
				code: 'E_ACTION_NOT_WIRED'
			});
		}
		expect(unwiredOutsideActions(['module-tests:invoke'])).toEqual([]);
		expect(git('status', '--porcelain')).toBe('');
	});
});

test('registry:update is wired but refuses direct calls without runner proof', async () => {
	await withTempRepo(async ({ root, git }) => {
		const host = outside(root);
		for (const request of [{}, { parts: ['card'] }, { item, parts: ['card'] }]) {
			await expect(host('registry', 'update', request)).rejects.toMatchObject({
				code: 'E_ACTION_NOT_WIRED'
			});
		}
		expect(unwiredOutsideActions(['registry:update'])).toEqual([]);
		expect(git('status', '--porcelain')).toBe('');
	});
});

test('part-tester:run is wired but refuses direct calls without runner proof', async () => {
	await withTempRepo(async ({ root, git }) => {
		const host = outside(root);
		for (const request of [
			{},
			{ part: 'card', target: 'src/Card.svelte' },
			{ item, part: 'card', target: 'src/Card.svelte' }
		]) {
			await expect(host('part-tester', 'run', request)).rejects.toMatchObject({
				code: 'E_ACTION_NOT_WIRED'
			});
		}
		expect(unwiredOutsideActions(['part-tester:run'])).toEqual([]);
		expect(EXTENDED_HANDLERS['part-tester:run'], 'part-tester:run must be registered').toBeTypeOf(
			'function'
		);
		expect(git('status', '--porcelain')).toBe('');
	});
});

test('test-factory:invoke is wired but refuses direct calls without runner proof', async () => {
	await withTempRepo(async ({ root, git }) => {
		const host = outside(root);
		for (const request of [
			{},
			{ target: 'dev', modes: ['mock', 'live'], budgetUsd: 0.5 },
			{ target: 'dev', modes: ['mock'], budgetUsd: 0, passed: true }
		]) {
			await expect(host('test-factory', 'invoke', request)).rejects.toMatchObject({
				code: 'E_ACTION_NOT_WIRED'
			});
		}
		expect(unwiredOutsideActions(['test-factory:invoke'])).toEqual([]);
		expect(
			EXTENDED_HANDLERS['test-factory:invoke'],
			'test-factory:invoke must be registered'
		).toBeTypeOf('function');
		expect(git('status', '--porcelain')).toBe('');
	});
});

function targetPrepareRequest(repo: TemporaryRepo) {
	const approvedPlan = {
		schemaVersion: 1,
		name: 'Card',
		parts: ['card'],
		sections: [{ id: 'card', content: 'Show card', path: 'src/Card.svelte' }],
		shared: []
	};
	const bytes = JSON.stringify(approvedPlan, null, 2) + '\n';
	mkdirSync(join(repo.root, 'src'), { recursive: true });
	writeFileSync(join(repo.root, 'plan.json'), bytes);
	writeFileSync(join(repo.root, 'src/Card.svelte'), '<p>Card</p>');
	repo.git('add', '.');
	repo.git('commit', '-qm', 'plan');
	const planCommit = repo.git('rev-parse', 'HEAD');
	const planSha256 = createHash('sha256').update(bytes).digest('hex');
	const plan = { item, name: 'Card', branch, target: 'page', from: planCommit, parts: ['card'] };
	const request = {
		item,
		buildName: 'Card',
		planPath: 'plan.json',
		planCommit,
		planSha256,
		approvedPlan,
		plan,
		targets: ['page']
	};
	return { request, planSha256 };
}

test('target:prepare is wired to the real adapter and rejects malformed requests', async () => {
	await withTempRepo(async (repo) => {
		const { request, planSha256 } = targetPrepareRequest(repo);
		const host = outside(repo.root);
		const plausible = {
			item,
			branch,
			receipt,
			part: 'card',
			targets: ['dev'],
			plan: { parts: ['card'] }
		};
		for (const malformed of [{}, plausible, { ...request, planSha256: '0'.repeat(64) }]) {
			await expect(host('target', 'prepare', malformed)).rejects.toMatchObject({
				code: 'INVALID_BUILD_REQUEST'
			});
		}
		expect(unwiredOutsideActions(['target:prepare'])).toEqual([]);
		const handler = EXTENDED_HANDLERS['target:prepare'];
		expect(handler, 'target:prepare must be registered').toBeTypeOf('function');
		const direct = prepareUiTargets(repo.root, request);
		expect(direct).toMatchObject({
			ok: true,
			prepared: [{ part: 'card', path: 'src/Card.svelte', content: 'Show card', planSha256 }],
			judgeRows: [{ part: 'card', status: 'pending-review' }]
		});
		expect(handler(repo.root, request)).toEqual(direct);
		await expect(host('target', 'prepare', request)).resolves.toEqual(direct);
		expect(repo.git('status', '--porcelain')).toBe('');
	});
});

test('hasLocalBuildBranch checks only local refs/heads/build/<item> without invalid refs', async () => {
	await withTempRepo(async (repo) => {
		expect(hasLocalBuildBranch(repo.root, item)).toBe(false);
		expect(hasLocalBuildBranch(repo.root, '../main')).toBe(false);
		commitReceipt(repo, '{}');
		repo.git('branch', branch);
		expect(hasLocalBuildBranch(repo.root, item)).toBe(true);
		expect(hasLocalBuildBranch(repo.root, 'other')).toBe(false);
	});
});
