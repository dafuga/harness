import {
	parseRegistryFile,
	registryFileText,
	upsertEntry
} from '../../../src/commands/development-tooling/build-command/componentRegistry';
import type {
	RegistryClaim,
	RegistryEntry
} from '../../../src/commands/development-tooling/build-command/componentRegistry.types';
import { git, repoConfig, shared, write } from './componentRegistryRepos';

const tests = 'packages/hub/test/components/shared-primitives';
const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/** The files of a shared component of the fixture: its file, its test and its unit manifest. */
export const fileOf = (name: string) => `${shared}/${name}.svelte`;
export const testOf = (name: string) => `${tests}/${kebab(name)}.test.ts`;
export const unitOf = (name: string) =>
	`specification/units/hub.component.shared-primitives-${kebab(name)}.json`;
export const travels = (name: string) => [fileOf(name), testOf(name), unitOf(name)].sort();

const manifest = (id: string, source: string) =>
	JSON.stringify({ schemaVersion: 1, id, owns: { source: [source] } }, null, '\t') + '\n';

/** A component as a build leaves it: it imports `imports`, its test imports it, one unit owns it. */
export function componentFiles(name: string, imports: string[] = []): Record<string, string> {
	const lines = imports.map((from, index) => `\timport Part${index} from '${from}';\n`).join('');
	const id = `hub.component.shared-primitives-${kebab(name)}`;
	return {
		[fileOf(name)]: `<script lang="ts">\n${lines}</script>\n<span>${name}</span>\n`,
		[testOf(name)]:
			`import ${name} from '../../../src/components/shared-primitives/${name}.svelte';\nvoid ${name};\n`,
		[unitOf(name)]: manifest(id, fileOf(name))
	};
}

/** The hub package's aliases, as its svelte.config.js declares them. */
export const hubConfig = {
	'packages/hub/svelte.config.js':
		"export default { kit: { alias: { $shared: '../reports/src/components' } } };\n"
};

const current = (root: string) => git(root, 'rev-parse', '--abbrev-ref', 'HEAD');

/** Commit files on a branch of their own, cut from main and pushed: returns the pin they stand at. */
export function shareAside(root: string, branch: string, files: Record<string, string>) {
	const back = current(root);
	git(root, 'fetch', '-q', 'origin', 'main');
	git(root, 'checkout', '-q', '-b', branch, 'FETCH_HEAD');
	write(root, files);
	git(root, 'commit', '-q', '-m', `feat: share on ${branch}`);
	git(root, 'push', '-q', 'origin', branch);
	const pin = git(root, 'rev-parse', 'HEAD');
	git(root, 'checkout', '-q', back);
	return pin;
}

/** Another page's commit of these files on the shared branch's tip, pushed. */
export function onShared(root: string, files: Record<string, string>, subject = 'chore: other') {
	const back = current(root);
	git(root, 'fetch', '-q', 'origin', 'build/integration');
	git(root, 'checkout', '-q', '--detach', 'FETCH_HEAD');
	write(root, files);
	git(root, 'commit', '-q', '-m', subject);
	git(root, 'push', '-q', 'origin', 'HEAD:refs/heads/build/integration');
	const made = git(root, 'rev-parse', 'HEAD');
	git(root, 'checkout', '-q', back);
	return made;
}

/** A commit of these files on main, pushed after the shared branch was cut from it. */
export function onMain(root: string, files: Record<string, string>) {
	const back = current(root);
	git(root, 'fetch', '-q', 'origin', 'main');
	git(root, 'checkout', '-q', '--detach', 'FETCH_HEAD');
	write(root, files);
	git(root, 'commit', '-q', '-m', 'feat: land on main');
	git(root, 'push', '-q', 'origin', 'HEAD:refs/heads/main');
	const made = git(root, 'rev-parse', 'HEAD');
	git(root, 'checkout', '-q', back);
	return made;
}

/** An entry of the list for a component a build passed on another branch, at `pin`. */
export const pinnedEntry = (name: string, branch: string, pin: string): RegistryEntry => ({
	...{ component: name, target: fileOf(name), files: [fileOf(name), testOf(name)] },
	...{ owner: 'vsg883', status: 'EXISTING', branch, commit: pin },
	...{ at: '2026-12-04T15:30:00.000Z', aliases: [`Content${name}`], note: 'REGISTRY v1' }
});

/** Write entries into the shared branch's list file, as the page that listed them did. */
export function listOnShared(root: string, entries: RegistryEntry[]) {
	git(root, 'fetch', '-q', 'origin', 'build/integration');
	const before = parseRegistryFile(git(root, 'show', `FETCH_HEAD:${repoConfig.file}`));
	const rows = entries.reduce(upsertEntry, before);
	return onShared(root, { [repoConfig.file]: registryFileText(rows) }, 'chore: list on shared');
}

/**
 * A build's passed component on its own branch, with what its checkout holds beside it: the
 * components it imports (brought there when the build reused them), a page unit that only names
 * its file, and a stray file of the batch.
 */
export function builtComponent(root: string, name: string, imports: string[], beside = {}) {
	const page = JSON.stringify({ id: 'hub.page.settings', uses: [fileOf(name)] }) + '\n';
	write(root, {
		...componentFiles(name, imports),
		...hubConfig,
		...beside,
		...{ 'specification/units/hub.page.settings.json': page, 'batch-notes.txt': 'x\n' }
	});
	git(root, 'commit', '-q', '-m', `feat: land the built ${name}`);
	return git(root, 'rev-parse', 'HEAD');
}

export const claimOf = (name: string, commit?: string): RegistryClaim => ({
	...{ component: name, target: fileOf(name), files: [fileOf(name), testOf(name)] },
	...{ receipt: 'ab12' },
	...(commit ? { commit } : {})
});

/** What happened on the shared branch since `before`: each commit's subject and its files. */
export function sharedSince(origin: string, before: string) {
	const range = `${before}..build/integration`;
	const commits = git(origin, 'rev-list', '--reverse', range).split('\n').filter(Boolean);
	return commits.map((commit) => ({
		commit,
		subject: git(origin, 'show', '-s', '--format=%s', commit),
		body: git(origin, 'show', '-s', '--format=%b', commit),
		files: git(origin, 'diff', '--name-only', `${commit}^`, commit).split('\n').sort()
	}));
}

/** The branch LabelValuePair passed on, away from the shared branch. */
export const aside = 'share/label-value';

/** LabelValuePair passed on another branch and is listed at that pin; the shared branch has no file of it. */
export function pairAside(clone: string, imports: string[] = []) {
	const pin = shareAside(clone, aside, componentFiles('LabelValuePair', imports));
	listOnShared(clone, [pinnedEntry('LabelValuePair', aside, pin)]);
	return pin;
}

/** DestinationRow as its build left it on a batch branch, beside the LabelValuePair it reused. */
export const builtRow = (
	root: string,
	imports = ['./LabelValuePair.svelte'],
	beside: Record<string, string> = componentFiles('LabelValuePair')
) => builtComponent(root, 'DestinationRow', imports, beside);

/** The entry a build writes of its passed DestinationRow, before it is pinned. */
export const rowEntry = (commit: string): RegistryEntry => ({
	...claimOf('DestinationRow'),
	...{ owner: 'HubSettingsHomePage', status: 'EXISTING', branch: 'batch-a' },
	...{ commit, at: '2026-12-04T16:00:00.000Z' }
});
