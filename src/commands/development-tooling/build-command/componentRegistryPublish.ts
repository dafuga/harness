// @harness-uid u_kw7hf3onif
import { randomBytes } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import {
	findRow,
	mergeAliases,
	mergeNotes,
	parseRegistryFile,
	registryEntry,
	registryFileText,
	upsertEntry
} from './componentRegistry';
import type { RegistryConfig, RegistryEntry, RegistryRow } from './componentRegistry.types';
import { pinOf, publishNeeds, type SharedFiles } from './componentRegistryNeeds';
import { registryIdentity, sharedTip } from './componentRegistryTip';

/**
 * A private index on the shared branch's tip: files are staged and committed there, so the
 * checkout, its index and its branch stay as they are.
 */
async function privateIndex(git: GitAdapter, tip: string) {
	// Git names the path from the repository root, which is not always where this process stands.
	const name = `registry-${randomBytes(6).toString('hex')}`;
	const index = resolve(git.root, await git.run(['rev-parse', '--git-path', name]));
	const env = { ...registryIdentity, GIT_INDEX_FILE: index };
	const add = (mode: string, blob: string, path: string) =>
		git.run(['update-index', '--add', '--cacheinfo', `${mode},${blob},${path}`], { env });
	await git.run(['read-tree', tip], { env });
	return {
		/** A component's files, each exactly as its commit holds it. */
		stage: async (unit: SharedFiles) => {
			for (const file of unit.files) {
				const listed = (await git.attempt(['ls-tree', unit.commit, '--', file])) ?? '';
				const [mode, , blob] = listed.split(/\s+/);
				if (blob) await add(mode, blob, file);
			}
		},
		text: async (path: string, text: string) =>
			add('100644', await git.run(['hash-object', '-w', '--stdin'], { input: text }), path),
		/** What is staged as a commit on `parent`, or `parent` itself when nothing changed. */
		commit: async (parent: string, ...message: string[]) => {
			const tree = await git.run(['write-tree'], { env });
			if (tree === (await git.run(['rev-parse', `${parent}^{tree}`]))) return parent;
			const said = message.flatMap((line) => ['-m', line]);
			return git.run(['commit-tree', tree, '-p', parent, ...said], { env });
		},
		done: () => rm(index, { force: true })
	};
}

/** An imported component's entry once the shared branch holds its files: its pin moves there. */
function repinned(row: RegistryRow, branch: string, commit: string): RegistryEntry {
	const from = `brought unchanged from ${row.branch ?? 'no branch'}@${row.commit}`;
	const note = [row.note, from].filter(Boolean).join('; ');
	return { ...registryEntry.parse(row), branch, commit, note };
}

/**
 * The commits of one publish on the shared branch's tip: each imported component the branch
 * lacks, unchanged from its pin and named with it; the component's own files as its build left
 * them; then the list's file, with the entry pinned to that commit and each brought component
 * of the list pinned to the commit that brought it.
 */
async function shareCommits(
	git: GitAdapter,
	config: RegistryConfig,
	entry: RegistryEntry,
	needs: { tip: string; bring: SharedFiles[]; own: SharedFiles }
) {
	const { tip } = needs;
	const index = await privateIndex(git, tip);
	try {
		const moved: RegistryEntry[] = [];
		let head = tip;
		for (const unit of needs.bring) {
			const row = unit.row!;
			await index.stage(unit);
			const subject = `feat: bring the shared ${unit.component} from ${pinOf(row)}`;
			const why = `Unchanged, as pinned at ${row.commit} on ${row.branch ?? 'no branch'}: the passed ${entry.component} imports it.`;
			head = await index.commit(head, subject, why);
			// A component found only as a file of another branch has no entry to move.
			if (row.from !== 'tree') moved.push(repinned(row, config.branch, head));
		}
		await index.stage(needs.own);
		const files = await index.commit(head, `feat: share the passed ${entry.component}`);
		const before = parseRegistryFile(await git.attempt(['show', `${tip}:${config.file}`]));
		const pinned = { ...entry, status: 'EXISTING' as const, branch: config.branch, commit: files };
		await index.text(config.file, registryFileText([...moved, pinned].reduce(upsertEntry, before)));
		const note = `chore: list ${entry.component} as an existing shared component`;
		return { files, list: await index.commit(files, note) };
	} finally {
		await index.done();
	}
}

/**
 * Flip a passed component to EXISTING on the shared branch: push its own files (with its unit
 * manifest), the imported components the branch lacks, and its entry, and nothing else of the
 * build. An import that is neither on the branch nor EXISTING in the list stops the publish with
 * its `reason`, and nothing is pushed. The push is never forced: one that loses a race is made
 * again on the new tip, up to the configured tries, and a publish that gives up leaves the branch
 * as others made it. `raced` is called before each push, for tests of a lost race.
 */
export async function publishComponent(
	git: GitAdapter,
	config: RegistryConfig,
	pass: { entry: RegistryEntry; source: string },
	hooks: { raced?: (attempt: number) => Promise<void> } = {}
): Promise<{ published: boolean; commit?: string; tries: number; reason?: string }> {
	for (let attempt = 1; attempt <= config.publishTries; attempt++) {
		const tip = await sharedTip(git, config);
		if (!tip) return { published: false, tries: attempt };
		const needs = await publishNeeds(git, config, pass, tip);
		if ('reason' in needs) return { published: false, tries: attempt, reason: needs.reason };
		const made = await shareCommits(git, config, pass.entry, { tip, ...needs });
		await hooks.raced?.(attempt);
		const to = `${made.list}:refs/heads/${config.branch}`;
		const pushed = await git.exec(['push', '--quiet', config.remote, to]);
		if (pushed.code === 0) return { published: true, commit: made.files, tries: attempt };
	}
	return { published: false, tries: config.publishTries };
}

async function commitAliasEntry(
	git: GitAdapter,
	config: RegistryConfig,
	data: { tip: string; before: RegistryEntry[]; updated: RegistryEntry; note: string }
) {
	const index = await privateIndex(git, data.tip);
	try {
		await index.text(config.file, registryFileText(upsertEntry(data.before, data.updated)));
		const alias = data.updated.aliases?.at(-1) ?? '';
		const msg = `chore: alias ${alias} to ${data.updated.component}`;
		const commit = await index.commit(data.tip, msg, data.note);
		const to = `${commit}:refs/heads/${config.branch}`;
		return (await git.exec(['push', '--quiet', config.remote, to])).code === 0;
	} finally {
		await index.done();
	}
}

function buildAliasedEntry(
	current: RegistryEntry,
	seen: RegistryRow,
	patch: { alias: string; note: string }
): RegistryEntry | undefined {
	const aliases = mergeAliases(current.aliases, [patch.alias]);
	if (aliases.length === (current.aliases?.length ?? 0)) return undefined;
	const mergedNote = mergeNotes(current.note, patch.note);
	const crop = current.crop ?? seen.crop;
	return {
		...registryEntry.parse(current),
		aliases,
		...(crop ? { crop } : {}),
		...(mergedNote ? { note: mergedNote } : {})
	};
}

/**
 * Record `alias` and `note` on an EXISTING entry in the shared branch's registry file without
 * changing its owner, files, commit or checkout. Retries up to `config.publishTries` on race.
 */
export async function aliasPublishedComponent(
	git: GitAdapter,
	config: RegistryConfig,
	seen: RegistryRow,
	patch: { alias: string; note: string }
): Promise<boolean> {
	for (let attempt = 1; attempt <= config.publishTries; attempt++) {
		const tip = await sharedTip(git, config);
		if (!tip) return false;
		const before = parseRegistryFile(await git.attempt(['show', `${tip}:${config.file}`]));
		const current = findRow(before, seen.target) ?? seen;
		const updated = buildAliasedEntry(current, seen, patch);
		if (!updated) return true;
		if (await commitAliasEntry(git, config, { tip, before, updated, note: patch.note }))
			return true;
	}
	return false;
}
