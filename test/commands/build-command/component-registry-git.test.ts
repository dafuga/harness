import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { gitRegistry } from '../../../src/commands/development-tooling/build-command/componentRegistryGit';
import {
	chip,
	git,
	pill,
	pillClaim,
	registryRepos,
	repoConfig,
	write
} from './componentRegistryRepos';

let repos: Awaited<ReturnType<typeof registryRepos>>;
const four = () => Date.parse('2026-12-04T16:00:00.000Z');
/** The list as one page's plan or build reaches it, from one of the two checkouts. */
const list = (root: string, page: string) => gitRegistry(root, repoConfig, page, four);
const pillOf = async (root: string, page: string) =>
	(await list(root, page).view()).find((row) => row.component === 'Pill');

beforeEach(async () => {
	repos = await registryRepos();
});
afterEach(() => repos.done());

describe('reading the list through the git remote', { timeout: 60_000 }, () => {
	test('a checkout sees an existing component without rebasing onto the shared branch', async () => {
		const head = git(repos.a, 'rev-parse', 'HEAD');
		const rows = await list(repos.a, 'HubListsPage').view();
		expect(rows).toMatchObject([
			{
				...{ component: 'StatusChip', owner: 'xy6k6y', status: 'EXISTING', from: 'file' },
				...{ branch: 'build/integration', commit: repos.chipCommit, receipt: 'ab12' }
			}
		]);
		expect(git(repos.a, 'rev-parse', 'HEAD')).toBe(head);
		expect(existsSync(join(repos.a, chip))).toBe(false);
		// The pinned commit is fetched on request, so its file can be brought in.
		await list(repos.a, 'HubListsPage').fetch(rows[0]);
		expect(git(repos.a, 'show', `${repos.chipCommit}:${chip}`)).toBe('<span>chip</span>');
	});

	test('a shared branch without the file lists nothing; a file on it still counts as existing', async () => {
		const bare = gitRegistry(repos.a, { ...repoConfig, branch: 'main' }, 'HubListsPage', four);
		expect(await bare.view()).toEqual([]);
		// The other way round: no entry names the chip, but the shared branch holds its file.
		const also = { ...repoConfig, file: 'none.json' };
		const rows = await gitRegistry(repos.a, also, 'HubListsPage', four).view([
			chip,
			'nowhere.svelte'
		]);
		expect(rows).toMatchObject([
			{ component: 'StatusChip', status: 'EXISTING', from: 'tree', branch: 'build/integration' }
		]);
		expect(rows[0].commit).toBe(repos.tip());
	});
});

describe('planning a component across computers', { timeout: 60_000 }, () => {
	test('the first plan to propose it owns it; the second sees whose it is', async () => {
		expect(await list(repos.a, 'HubListsPage').plan(pillClaim())).toBe(true);
		expect(await list(repos.b, 'HubTasksPage').plan(pillClaim())).toBe(false);
		expect(await pillOf(repos.b, 'HubTasksPage')).toMatchObject({
			...{ owner: 'HubListsPage', status: 'PLANNED', branch: 'batch-a', from: 'ref' },
			at: '2026-12-04T16:00:00.000Z'
		});
		expect(repos.refs()).toContain('refs/harness/components/packages-hub/pill');
	});

	test('two plans that propose it at the same moment get one owner', async () => {
		const asked = [list(repos.a, 'HubListsPage'), list(repos.b, 'HubTasksPage')];
		const won = await Promise.all(asked.map((port) => port.plan(pillClaim())));
		expect(won.filter(Boolean)).toHaveLength(1);
	});

	test('a planned component changes hands only by compare-and-swap on the row that was seen', async () => {
		await list(repos.a, 'HubListsPage').plan(pillClaim());
		const seen = (await pillOf(repos.b, 'HubTasksPage'))!;
		expect(await list(repos.b, 'HubTasksPage').plan(pillClaim(), seen)).toBe(true);
		// A third page that read the same row loses: the ref moved under it.
		expect(await list(repos.a, 'HubHomePage').plan(pillClaim(), seen)).toBe(false);
		expect(await pillOf(repos.a, 'HubHomePage')).toMatchObject({
			...{ owner: 'HubTasksPage', status: 'PLANNED', branch: 'batch-b' }
		});
	});

	test('a failed build is recorded with its evidence, and only by the page that owns it', async () => {
		await list(repos.a, 'HubListsPage').plan(pillClaim());
		await list(repos.b, 'HubTasksPage').failed({ ...pillClaim(), evidence: '/not-mine' });
		expect((await pillOf(repos.b, 'HubTasksPage'))?.status).toBe('PLANNED');
		await list(repos.a, 'HubListsPage').failed({ ...pillClaim(), evidence: '/evidence/Pill' });
		expect(await pillOf(repos.b, 'HubTasksPage')).toMatchObject({
			...{ owner: 'HubListsPage', status: 'FAIL', evidence: '/evidence/Pill' }
		});
	});
});

describe(
	'preserving and retrying crop aliases across failures and ref races',
	{ timeout: 60_000 },
	() => {
		const crop = 'a'.repeat(64);

		test('failed() and takeover plan() keep crop, aliases, and note on the ref', async () => {
			const claim = { ...pillClaim(), crop, aliases: ['StateChip'], note: 'aliased StateChip' };
			expect(await list(repos.a, 'HubListsPage').plan(claim)).toBe(true);
			await list(repos.a, 'HubListsPage').failed({ ...pillClaim(), evidence: '/evidence/Pill' });
			const failedRow = await pillOf(repos.b, 'HubTasksPage');
			expect(failedRow).toMatchObject({ status: 'FAIL', crop, aliases: ['StateChip'] });
			expect(failedRow?.note).toContain('aliased StateChip');

			expect(await list(repos.b, 'HubTasksPage').plan(pillClaim(), failedRow)).toBe(true);
			const taken = await pillOf(repos.a, 'HubListsPage');
			expect(taken).toMatchObject({
				owner: 'HubTasksPage',
				status: 'PLANNED',
				crop,
				aliases: ['StateChip']
			});
		});

		test('alias() retries on ref races and falls back when a PLANNED ref becomes EXISTING', async () => {
			expect(await list(repos.a, 'HubListsPage').plan({ ...pillClaim(), crop })).toBe(true);
			const staleSeen = (await pillOf(repos.b, 'HubTasksPage'))!;
			expect(await list(repos.a, 'OtherPage').alias!(staleSeen, 'FirstAlias', 'note 1')).toBe(true);
			expect(await list(repos.b, 'HubTasksPage').alias!(staleSeen, 'SecondAlias', 'note 2')).toBe(
				true
			);
			expect((await pillOf(repos.b, 'HubTasksPage'))?.aliases).toEqual([
				'FirstAlias',
				'SecondAlias'
			]);

			write(repos.a, { [pill]: '<span>pill</span>\n' });
			git(repos.a, 'commit', '-q', '-m', 'feat: land Pill');
			const commit = git(repos.a, 'rev-parse', 'HEAD');
			await list(repos.a, 'HubListsPage').passed({ ...pillClaim(), commit });
			expect(await list(repos.b, 'HubTasksPage').alias!(staleSeen, 'ThirdAlias', 'note 3')).toBe(
				true
			);
			const rows = await list(repos.b, 'HubTasksPage').view();
			expect(rows.find((row) => row.component === 'Pill')?.aliases).toEqual([
				'FirstAlias',
				'SecondAlias',
				'ThirdAlias'
			]);
		});
	}
);
