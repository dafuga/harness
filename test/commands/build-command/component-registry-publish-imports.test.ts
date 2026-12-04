import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { parseRegistryFile } from '../../../src/commands/development-tooling/build-command/componentRegistry';
import { gitRegistry } from '../../../src/commands/development-tooling/build-command/componentRegistryGit';
import {
	aside,
	builtRow,
	claimOf,
	componentFiles,
	fileOf,
	listOnShared,
	onMain,
	onShared,
	pairAside,
	pinnedEntry,
	shareAside,
	sharedSince,
	testOf,
	travels
} from './componentRegistryImportRepos';
import { git, registryRepos, repoConfig } from './componentRegistryRepos';

let repos: Awaited<ReturnType<typeof registryRepos>>;
const four = () => Date.parse('2026-12-04T16:00:00.000Z');
const entryOf = (name: string) =>
	parseRegistryFile(git(repos.origin, 'show', `build/integration:${repoConfig.file}`)).find(
		(row) => row.component === name
	)!;
const page = () => gitRegistry(repos.a, repoConfig, 'HubSettingsHomePage', four);
const blob = (commit: string, file: string) => git(repos.origin, 'rev-parse', `${commit}:${file}`);
const shares = ['feat: share the passed DestinationRow'];
const lists = ['chore: list DestinationRow as an existing shared component'];

beforeEach(async () => {
	repos = await registryRepos();
});
afterEach(() => repos.done());

describe(
	'a passed component that imports one pinned on another branch',
	{ timeout: 60_000 },
	() => {
		test('the import is pushed first, unchanged from its pin, in a commit that names the pin', async () => {
			const pin = pairAside(repos.b);
			const before = repos.tip();
			const shared = await page().passed(claimOf('DestinationRow', builtRow(repos.a)));
			expect(shared).toMatchObject({ published: true, branch: 'build/integration' });
			const [brought, files, list, ...rest] = sharedSince(repos.origin, before);
			expect(rest).toEqual([]);
			expect(brought.subject).toBe(
				`feat: bring the shared LabelValuePair from ${aside}@${pin.slice(0, 7)}`
			);
			expect(brought.body).toContain(pin);
			expect(brought.files).toEqual(travels('LabelValuePair'));
			for (const file of brought.files) expect(blob(brought.commit, file)).toBe(blob(pin, file));
			// The component's own commit holds its file, its test and the one manifest that owns it.
			expect(files).toMatchObject({ subject: shares[0], files: travels('DestinationRow') });
			expect(shared.commit).toBe(files.commit);
			expect(list).toMatchObject({ subject: lists[0], files: [repoConfig.file] });
		});

		test('the import’s pin moves to the shared branch commit that now holds its files', async () => {
			const pin = pairAside(repos.b);
			const before = repos.tip();
			await page().passed(claimOf('DestinationRow', builtRow(repos.a)));
			const [brought, files] = sharedSince(repos.origin, before);
			const pair = entryOf('LabelValuePair');
			expect(pair).toMatchObject({
				...{ owner: 'vsg883', status: 'EXISTING', branch: 'build/integration' },
				...{ commit: brought.commit, aliases: ['ContentLabelValuePair'] },
				files: [fileOf('LabelValuePair'), testOf('LabelValuePair')]
			});
			expect(pair.note).toContain('REGISTRY v1');
			expect(pair.note).toContain(`${aside}@${pin}`);
			expect(entryOf('DestinationRow')).toMatchObject({
				...{ status: 'EXISTING', branch: 'build/integration', commit: files.commit },
				files: [fileOf('DestinationRow'), testOf('DestinationRow')]
			});
		});
	}
);

describe('an import the shared branch already holds', { timeout: 60_000 }, () => {
	test('is not pushed a second time, and its pin stays where it was', async () => {
		const pin = pairAside(repos.b);
		const there = onShared(repos.b, componentFiles('LabelValuePair'), 'feat: brought earlier');
		const before = repos.tip();
		await page().passed(claimOf('DestinationRow', builtRow(repos.a)));
		const since = sharedSince(repos.origin, before);
		expect(since.map((made) => made.subject)).toEqual([...shares, ...lists]);
		const touched = ['log', '--format=%H', 'build/integration', '--', fileOf('LabelValuePair')];
		expect(git(repos.origin, ...touched)).toBe(there);
		expect(entryOf('LabelValuePair')).toMatchObject({ branch: aside, commit: pin });
	});

	test('is found through the package’s own aliases too', async () => {
		onShared(repos.b, { 'packages/reports/src/components/Modal.svelte': '<div></div>\n' });
		const before = repos.tip();
		const source = builtRow(repos.a, ['$shared/Modal.svelte', 'svelte', '$app/paths'], {});
		const shared = await page().passed(claimOf('DestinationRow', source));
		expect(shared.published).toBe(true);
		const since = sharedSince(repos.origin, before);
		expect(since.map((made) => made.subject)).toEqual([...shares, ...lists]);
	});
});

describe('an import only another shared branch holds, such as main', { timeout: 60_000 }, () => {
	test('is brought from that branch’s tip as a file, and the list gains no entry for it', async () => {
		const modal = 'packages/reports/src/components/Modal.svelte';
		const main = onMain(repos.b, { [modal]: '<div></div>\n' });
		const before = repos.tip();
		const also = gitRegistry(
			repos.a,
			{ ...repoConfig, also: ['main'] },
			'HubSettingsHomePage',
			four
		);
		const source = builtRow(repos.a, ['$shared/Modal.svelte'], {});
		await also.passed(claimOf('DestinationRow', source));
		const [brought, ...rest] = sharedSince(repos.origin, before);
		expect(brought).toMatchObject({
			...{ subject: `feat: bring the shared Modal from main@${main.slice(0, 7)}`, files: [modal] }
		});
		expect(blob(brought.commit, modal)).toBe(blob(main, modal));
		expect(rest.map((made) => made.subject)).toEqual([...shares, ...lists]);
		expect(entryOf('Modal')).toBeUndefined();
	});
});

describe('an import that itself imports a component pinned elsewhere', { timeout: 60_000 }, () => {
	test('every one is brought from its own pin, the deepest first', async () => {
		const textPin = shareAside(repos.b, 'share/value-text', componentFiles('ValueText'));
		// LabelValuePair's own branch never held ValueText: its pin's tree cannot resolve the import.
		const pairPin = pairAside(repos.b, ['./ValueText.svelte']);
		listOnShared(repos.b, [pinnedEntry('ValueText', 'share/value-text', textPin)]);
		const before = repos.tip();
		const beside = {
			...componentFiles('LabelValuePair', ['./ValueText.svelte']),
			...componentFiles('ValueText')
		};
		const source = builtRow(repos.a, undefined, beside);
		await page().passed(claimOf('DestinationRow', source));
		const since = sharedSince(repos.origin, before);
		expect(since.map((made) => made.subject)).toEqual([
			`feat: bring the shared ValueText from share/value-text@${textPin.slice(0, 7)}`,
			`feat: bring the shared LabelValuePair from ${aside}@${pairPin.slice(0, 7)}`,
			...shares,
			...lists
		]);
		expect(since[0].files).toEqual(travels('ValueText'));
		expect(since[1].files).toEqual(travels('LabelValuePair'));
		expect(entryOf('ValueText')).toMatchObject({
			...{ branch: 'build/integration', commit: since[0].commit }
		});
		expect(entryOf('LabelValuePair')).toMatchObject({
			...{ branch: 'build/integration', commit: since[1].commit }
		});
	});
});
