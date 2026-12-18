import { readFileSync, symlinkSync, writeFileSync } from 'node:fs';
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

test('wires all five UIBuildFactory live actions and rejects invalid payloads without mutating git', async () => {
	const wired = [
		['target:prepare', 'INVALID_BUILD_REQUEST'],
		['module-tests:invoke', 'MODULE_UNIT_TESTS_FAILED'],
		['part-tester:run', 'PART_REVIEW_FAILED'],
		['registry:update', 'E_BAD_ACTION_REQUEST'],
		['test-factory:invoke', 'TEST_FACTORY_FAILED']
	] as const;
	expect(unwiredOutsideActions(wired.map(([key]) => key))).toEqual([]);
	await withTempRepo(async ({ root, git }) => {
		const host = outside(root);
		for (const [key, expectedCode] of wired) {
			const [family, action] = key.split(':');
			await expect(host(family, action, {})).rejects.toMatchObject({ code: expectedCode });
		}
		await expect(host('registry', 'update', { parts: ['../escape'] })).rejects.toMatchObject({
			code: 'E_BAD_ACTION_REQUEST'
		});
		expect(git('status', '--porcelain')).toBe('');
		await expect(host('registry', 'update', { parts: ['Header', 'Footer'] })).resolves.toEqual({
			ok: true,
			updated: 2,
			parts: ['Header', 'Footer']
		});
	});
});
