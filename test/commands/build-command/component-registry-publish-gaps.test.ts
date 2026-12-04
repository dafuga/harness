import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { GitAdapter } from '../../../src/adapters/git-source-history/GitAdapter';
import { gitRegistry } from '../../../src/commands/development-tooling/build-command/componentRegistryGit';
import { publishComponent } from '../../../src/commands/development-tooling/build-command/componentRegistryPublish';
import {
	aside,
	builtRow,
	claimOf,
	componentFiles,
	fileOf,
	listOnShared,
	onShared,
	pairAside,
	pinnedEntry,
	rowEntry,
	sharedSince
} from './componentRegistryImportRepos';
import { git, pushOther, registryRepos, repoConfig } from './componentRegistryRepos';

let repos: Awaited<ReturnType<typeof registryRepos>>;
const four = () => Date.parse('2026-12-04T16:00:00.000Z');
const page = () => gitRegistry(repos.a, repoConfig, 'HubSettingsHomePage', four);
const publish = (source: string, raced?: (attempt: number) => Promise<void>) =>
	publishComponent(
		new GitAdapter(repos.a),
		repoConfig,
		{ entry: rowEntry(source), source },
		{ raced }
	);
const subjects = (before: string) => sharedSince(repos.origin, before).map((made) => made.subject);
const tail = [
	'feat: share the passed DestinationRow',
	'chore: list DestinationRow as an existing shared component'
];

beforeEach(async () => {
	repos = await registryRepos();
});
afterEach(() => repos.done());

describe(
	'an import that is neither on the shared branch nor an existing component',
	{ timeout: 60_000 },
	() => {
		test('nothing is pushed, the component stays PLANNED and the reason names the import', async () => {
			const before = repos.tip();
			const source = builtRow(repos.a);
			const a = page();
			await a.plan(claimOf('DestinationRow'));
			await expect(a.passed(claimOf('DestinationRow', source))).rejects.toThrow(
				/^DestinationRow\.svelte imports \.\/LabelValuePair\.svelte, which is not on build\/integration and is not an existing shared component \(not in the list\)\.$/
			);
			expect(repos.tip()).toBe(before);
			const mine = (await a.view()).find((row) => row.component === 'DestinationRow');
			expect(mine).toMatchObject({ status: 'PLANNED', from: 'ref', owner: 'HubSettingsHomePage' });
		});

		test('an import another page only planned blocks too, and the reason says whose it is', async () => {
			const other = gitRegistry(repos.b, repoConfig, 'HubHomePage', four);
			await other.plan(claimOf('LabelValuePair'));
			const before = repos.tip();
			const done = await publish(builtRow(repos.a));
			expect(done).toMatchObject({ published: false, tries: 1 });
			expect(done.reason).toMatch(/imports \.\/LabelValuePair\.svelte.*\(PLANNED by HubHomePage\)/);
			expect(done.reason).not.toContain('\n');
			expect(repos.tip()).toBe(before);
		});

		test('an existing component whose pin the remote does not hold blocks with that reason', async () => {
			const gone = 'f'.repeat(40);
			listOnShared(repos.b, [pinnedEntry('LabelValuePair', 'share/deleted', gone)]);
			const done = await publish(builtRow(repos.a));
			expect(done.published).toBe(false);
			expect(done.reason).toMatch(/LabelValuePair\.svelte.*its pin share\/deleted@fffffff/);
		});

		test('a missing import of an import blocks the whole publish, and nothing is brought', async () => {
			pairAside(repos.b, ['./ValueText.svelte']);
			const before = repos.tip();
			const done = await publish(builtRow(repos.a));
			expect(done.published).toBe(false);
			expect(done.reason).toMatch(
				/^LabelValuePair\.svelte imports \.\/ValueText\.svelte, which is not on/
			);
			expect(repos.tip()).toBe(before);
		});

		test('an alias import that resolves to no file on the shared branch blocks as well', async () => {
			const done = await publish(builtRow(repos.a, ['$shared/Modal.svelte'], {}));
			expect(done.reason).toMatch(
				/^DestinationRow\.svelte imports \$shared\/Modal\.svelte, which is/
			);
		});
	}
);

describe(
	'another page pushes while a component and its import are published',
	{ timeout: 60_000 },
	() => {
		test('the lost push is made again on the new tip, the import still first', async () => {
			const pin = pairAside(repos.b);
			const before = repos.tip();
			const others: string[] = [];
			const raced = async (attempt: number) => {
				if (attempt === 1) others.push(pushOther(repos.b, 'another page'));
			};
			const done = await publish(builtRow(repos.a), raced);
			expect(done).toMatchObject({ published: true, tries: 2 });
			expect(subjects(before)).toEqual([
				'chore: another page',
				`feat: bring the shared LabelValuePair from ${aside}@${pin.slice(0, 7)}`,
				...tail
			]);
			expect(git(repos.origin, 'merge-base', '--is-ancestor', others[0], repos.tip())).toBe('');
		});

		test('when that page brought the same import, the retry does not push it a second time', async () => {
			pairAside(repos.b);
			const before = repos.tip();
			const raced = async (attempt: number) => {
				if (attempt === 1) onShared(repos.b, componentFiles('LabelValuePair'), 'feat: other page');
			};
			const done = await publish(builtRow(repos.a), raced);
			expect(done).toMatchObject({ published: true, tries: 2 });
			expect(subjects(before)).toEqual(['feat: other page', ...tail]);
			const touched = ['log', '--format=%s', 'build/integration', '--', fileOf('LabelValuePair')];
			expect(git(repos.origin, ...touched)).toBe('feat: other page');
		});
	}
);
