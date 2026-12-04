import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { gitRegistry } from '../../../src/commands/development-tooling/build-command/componentRegistryGit';
import {
	chip,
	git,
	pillClaim,
	registryRepos,
	repoConfig
} from './componentRegistryRepos';

let repos: Awaited<ReturnType<typeof registryRepos>>;
const at = (time: string) => () => Date.parse(time);
const four = at('2026-12-04T16:00:00.000Z');

beforeEach(async () => {
	repos = await registryRepos();
});
afterEach(() => repos.done());

describe('reading the registry through the git remote', { timeout: 60_000 }, () => {
	test('a batch sees a pass on the shared branch without rebasing onto it', async () => {
		const head = git(repos.a, 'rev-parse', 'HEAD');
		const rows = await gitRegistry(repos.a, repoConfig, 'batcha', four).view();
		expect(rows).toMatchObject([
			{
				...{ component: 'StatusChip', owner: 'xy6k6y', status: 'PASS', from: 'file' },
				...{ branch: 'build/integration', commit: repos.chipCommit, receipt: 'ab12' }
			}
		]);
		expect(git(repos.a, 'rev-parse', 'HEAD')).toBe(head);
		expect(existsSync(join(repos.a, chip))).toBe(false);
		// The registered commit is fetched on request, so its file can be brought in.
		await gitRegistry(repos.a, repoConfig, 'batcha', four).fetch(rows[0]);
		expect(git(repos.a, 'show', `${repos.chipCommit}:${chip}`)).toBe('<span>chip</span>');
	});

	test('a shared branch without a registry file is an empty registry', async () => {
		const bare = { ...repoConfig, branch: 'main' };
		expect(await gitRegistry(repos.a, bare, 'batcha', four).view()).toEqual([]);
	});
});

describe('reserving a component across computers', { timeout: 60_000 }, () => {
	test('the first writer wins; the second sees who builds it and since when', async () => {
		const a = gitRegistry(repos.a, repoConfig, 'batcha', four);
		const b = gitRegistry(repos.b, repoConfig, 'batchb', four);
		expect(await a.reserve(pillClaim())).toBe(true);
		expect(await b.reserve(pillClaim())).toBe(false);
		const seen = (await b.view()).find((row) => row.component === 'Pill');
		expect(seen).toMatchObject({
			...{ owner: 'batcha', status: 'building', branch: 'batch-a', from: 'ref' },
			...{ at: '2026-12-04T16:00:00.000Z', expires: '2026-12-04T18:00:00.000Z' }
		});
		expect(repos.refs()).toContain('refs/harness/components/packages-hub/pill');
		// Its own reservation is renewed, not lost, when the same build asks again.
		expect(await a.reserve(pillClaim(), (await a.view()).find((row) => row.from === 'ref'))).toBe(
			true
		);
	});

	test('two batches that ask at the same moment get one winner', async () => {
		const a = gitRegistry(repos.a, repoConfig, 'batcha', four);
		const b = gitRegistry(repos.b, repoConfig, 'batchb', four);
		const won = await Promise.all([a.reserve(pillClaim()), b.reserve(pillClaim())]);
		expect(won.filter(Boolean)).toHaveLength(1);
	});

	test('an expired reservation is taken by compare-and-swap, by one taker only', async () => {
		await gitRegistry(repos.a, repoConfig, 'batcha', four).reserve(pillClaim());
		const later = at('2026-12-04T19:00:00.000Z');
		const b = gitRegistry(repos.b, repoConfig, 'batchb', later);
		const stale = (await b.view()).find((row) => row.component === 'Pill')!;
		expect(Date.parse(stale.expires!)).toBeLessThan(later());
		expect(await b.reserve(pillClaim(), stale)).toBe(true);
		// A third run that read the same expired reservation loses: the ref moved under it.
		const c = gitRegistry(repos.a, repoConfig, 'batchc', later);
		expect(await c.reserve(pillClaim(), stale)).toBe(false);
		const held = (await c.view()).find((row) => row.component === 'Pill');
		expect(held).toMatchObject({ owner: 'batchb', status: 'building', branch: 'batch-b' });
	});

	test('a failed component is recorded with its evidence and no longer blocks', async () => {
		const a = gitRegistry(repos.a, repoConfig, 'batcha', four);
		await a.reserve(pillClaim());
		await a.failed({ ...pillClaim(), evidence: '/evidence/Pill' });
		const b = gitRegistry(repos.b, repoConfig, 'batchb', four);
		const failed = (await b.view()).find((row) => row.component === 'Pill')!;
		expect(failed).toMatchObject({ owner: 'batcha', status: 'FAIL', evidence: '/evidence/Pill' });
		expect(failed.expires).toBeUndefined();
		expect(await b.reserve(pillClaim(), failed)).toBe(true);
	});
});
