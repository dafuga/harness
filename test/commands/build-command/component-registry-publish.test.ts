import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { GitAdapter } from '../../../src/adapters/git-source-history/GitAdapter';
import { parseRegistryFile } from '../../../src/commands/development-tooling/build-command/componentRegistry';
import { gitRegistry } from '../../../src/commands/development-tooling/build-command/componentRegistryGit';
import { publishComponent } from '../../../src/commands/development-tooling/build-command/componentRegistryPublish';
import {
	builtPill,
	git,
	pill,
	pillClaim,
	pillTest,
	pushOther,
	registryRepos,
	repoConfig
} from './componentRegistryRepos';

let repos: Awaited<ReturnType<typeof registryRepos>>;
const four = () => Date.parse('2026-12-04T16:00:00.000Z');
const registered = () =>
	parseRegistryFile(git(repos.origin, 'show', `build/integration:${repoConfig.file}`));
const entry = (commit: string) => ({
	...pillClaim(),
	...{ owner: 'HubListsPage', status: 'EXISTING' as const, branch: 'batch-a' },
	...{ commit, at: '2026-12-04T16:00:00.000Z' }
});

beforeEach(async () => {
	repos = await registryRepos();
});
afterEach(() => repos.done());

describe('flipping a passed component to EXISTING', { timeout: 60_000 }, () => {
	test('it pushes the component’s own files and its entry, and nothing else of the batch', async () => {
		const before = repos.tip();
		const source = builtPill(repos.a);
		const a = gitRegistry(repos.a, repoConfig, 'HubListsPage', four);
		await a.plan(pillClaim());
		const shared = await a.passed(pillClaim(source));
		expect(shared).toMatchObject({ published: true, branch: 'build/integration' });
		const changed = git(repos.origin, 'diff', '--name-only', before, 'build/integration');
		expect(changed.split('\n').sort()).toEqual([repoConfig.file, pill, pillTest].sort());
		// The entry names the commit on the shared branch that holds the file, and its receipt.
		const mine = registered().find((row) => row.component === 'Pill')!;
		expect(mine).toMatchObject({
			...{
				owner: 'HubListsPage',
				status: 'EXISTING',
				branch: 'build/integration',
				receipt: 'ab12'
			},
			...{ commit: shared.commit, files: [pill, pillTest] }
		});
		expect(git(repos.origin, 'show', `${shared.commit}:${pill}`)).toBe('<span>pill</span>');
		expect(git(repos.origin, 'merge-base', '--is-ancestor', shared.commit, repos.tip())).toBe('');
		expect(registered().map((row) => row.component)).toEqual(['Pill', 'StatusChip']);
		// The component's own ref is gone, the batch branch stays unpushed and its tree untouched.
		expect(repos.refs().filter((ref) => !ref.startsWith('refs/heads/'))).toEqual([]);
		expect(repos.refs()).not.toContain('refs/heads/batch-a');
		expect(git(repos.a, 'rev-parse', 'HEAD')).toBe(source);
		expect(git(repos.a, 'status', '--porcelain')).toBe('');
	});

	test('a push that loses a race refetches and retries on the new tip, never forcing', async () => {
		const source = builtPill(repos.a);
		const others: string[] = [];
		const raced = async (attempt: number) => {
			if (attempt === 1) others.push(pushOther(repos.b, 'another batch'));
		};
		const done = await publishComponent(
			new GitAdapter(repos.a),
			repoConfig,
			{ entry: entry(source), source },
			{ raced }
		);
		expect(done).toMatchObject({ published: true, tries: 2 });
		// The other batch's commit is still there, under the published component.
		expect(git(repos.origin, 'merge-base', '--is-ancestor', others[0], repos.tip())).toBe('');
		expect(registered().map((row) => row.component)).toEqual(['Pill', 'StatusChip']);
	});
});

describe('a flip that cannot reach the shared branch', { timeout: 60_000 }, () => {
	test('it gives up after its bounded tries and leaves the shared branch as others made it', async () => {
		const source = builtPill(repos.a);
		const others: string[] = [];
		const raced = async () => void others.push(pushOther(repos.b, 'busy'));
		const done = await publishComponent(
			new GitAdapter(repos.a),
			{ ...repoConfig, publishTries: 3 },
			{ entry: entry(source), source },
			{ raced }
		);
		expect(done).toMatchObject({ published: false, tries: 3 });
		expect(others).toHaveLength(3);
		expect(repos.tip()).toBe(others[2]);
		expect(registered().map((row) => row.component)).toEqual(['StatusChip']);
	});

	test('switched off, nothing reaches the shared branch and the pass stands on the component’s own ref', async () => {
		const before = repos.tip();
		const source = builtPill(repos.a);
		const quiet = { ...repoConfig, publish: false };
		const a = gitRegistry(repos.a, quiet, 'HubListsPage', four);
		await a.plan(pillClaim());
		const kept = await a.passed(pillClaim(source));
		expect(kept).toMatchObject({ published: false, branch: 'batch-a', commit: source });
		expect(repos.tip()).toBe(before);
		const rows = await gitRegistry(repos.b, quiet, 'HubTasksPage', four).view();
		expect(rows.find((row) => row.component === 'Pill')).toMatchObject({
			...{
				owner: 'HubListsPage',
				status: 'EXISTING',
				branch: 'batch-a',
				commit: source,
				from: 'ref'
			}
		});
	});
});
