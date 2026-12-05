// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import type { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { shortCommit } from '../../../../packages/reports/src/helpers/strings/shortCommit';
import { unitsDirectory } from '../../../core/development-tooling/unitsConfig';
import { configAliases } from './buildReuse';
import { packageOf } from './componentRegistry';
import type { RegistryConfig, RegistryEntry, RegistryRow } from './componentRegistry.types';
import { importCandidates, importSpecifiers } from './componentRegistryImports';
import { viewRegistry } from './componentRegistryRead';

/** One component's files as one commit holds them: what travels to the shared branch together. */
export interface SharedFiles {
	component: string;
	commit: string;
	files: string[];
	/** The list's row of a component brought from its pin; absent on the passed component. */
	row?: RegistryRow;
}

/** What a publish pushes: the imports the shared branch lacks, deepest first, then the component. */
export type PublishNeeds = { bring: SharedFiles[]; own: SharedFiles } | { reason: string };

/** The files whose imports are read; a manifest names none. */
const read = /\.(svelte|ts|js|css)$/;

/** Where a row is pinned, as a person reads it. */
export const pinOf = (row: RegistryEntry) =>
	`${row.branch ?? 'no branch'}@${shortCommit(row.commit ?? '')}`;

const held = (row?: RegistryRow) => {
	if (!row) return 'not in the list';
	return row.status === 'EXISTING' ? `listed without a pin` : `${row.status} by ${row.owner}`;
};

/** Those of `paths` a commit holds as files. */
async function filesAt(git: GitAdapter, commit: string, paths: string[]) {
	const listed = (await git.attempt(['ls-tree', commit, '--', ...paths])) ?? '';
	const blobs = listed.split('\n').filter((line) => /^\d+ blob /.test(line));
	return blobs.map((line) => line.slice(line.indexOf('\t') + 1));
}

function owns(text: string | undefined, target: string) {
	try {
		const unit = JSON.parse(text ?? '') as { owns?: { source?: string[] } };
		return unit.owns?.source?.includes(target) ?? false;
	} catch {
		return false;
	}
}

/** The manifest of the unit that owns `target` at a commit: one file a unit, no index beside it. */
export async function unitManifest(git: GitAdapter, commit: string, target: string) {
	const quoted = ['grep', '-l', '-F', `"${target}"`, commit, '--', unitsDirectory];
	const found = ((await git.attempt(quoted)) ?? '').split('\n').filter(Boolean);
	for (const path of found.map((line) => line.slice(line.indexOf(':') + 1)))
		if (owns(await git.attempt(['show', `${commit}:${path}`]), target)) return path;
	return undefined;
}

/** What a component travels with, as `commit` holds it: its listed files and its unit manifest. */
async function travelling(git: GitAdapter, commit: string, entry: RegistryEntry) {
	const unit = await unitManifest(git, commit, entry.target);
	return filesAt(git, commit, [...new Set([...entry.files, ...(unit ? [unit] : [])])]);
}

/** Follows the imports of what is about to be pushed, against the shared branch's tip. */
class ImportWalk {
	readonly bring: SharedFiles[] = [];
	private readonly taken: Set<string>;
	private readonly aliases = new Map<string, Record<string, string>>();

	constructor(
		private readonly git: GitAdapter,
		private readonly config: RegistryConfig,
		private readonly tip: string,
		own: string[]
	) {
		this.taken = new Set(own);
	}

	/** Read every import of a component's files; the reason of the first that cannot be met. */
	async unit(unit: SharedFiles): Promise<string | undefined> {
		for (const file of unit.files.filter((path) => read.test(path))) {
			const text = (await this.git.attempt(['show', `${unit.commit}:${file}`])) ?? '';
			for (const specifier of importSpecifiers(text)) {
				const reason = await this.one(unit.commit, file, specifier);
				if (reason) return reason;
			}
		}
		return undefined;
	}

	/** One import: already travelling or on the shared branch, brought from its pin, or missing. */
	private async one(commit: string, file: string, specifier: string) {
		const { git, config } = this;
		const candidates = importCandidates(file, specifier, await this.aliasesOf(commit, file));
		if (!candidates.length || candidates.some((path) => this.taken.has(path))) return undefined;
		if ((await filesAt(git, this.tip, candidates)).length) return undefined;
		const said = `${posix.basename(file)} imports ${specifier}, which is not on ${config.branch}`;
		const rows = await viewRegistry(git, config, candidates, '');
		const row = rows.find((listed) => candidates.includes(listed.target));
		if (row?.status === 'EXISTING' && row.commit) return this.pinned(row, said);
		return `${said} and is not an existing shared component (${held(row)}).`;
	}

	/** Bring an existing component from its pin, its own imports first; a reason when it cannot be. */
	private async pinned(row: RegistryRow, said: string): Promise<string | undefined> {
		const { git, config } = this;
		const commit = row.commit!;
		if (!(await this.fetched(row)))
			return `${said}: its pin ${pinOf(row)} is not on ${config.remote}.`;
		const files = await travelling(git, commit, row);
		if (!files.includes(row.target)) return `${said}: its pin ${pinOf(row)} does not hold it.`;
		const brought = { component: row.component, commit, files, row };
		for (const path of files) this.taken.add(path);
		const deeper = await this.unit(brought);
		if (!deeper) this.bring.push(brought);
		return deeper;
	}

	/** The aliases of the importer's package, as the importer's own commit declares them. */
	private async aliasesOf(commit: string, file: string) {
		const config = posix.join(packageOf(file), 'svelte.config.js');
		const key = `${commit}:${config}`;
		if (!this.aliases.has(key))
			this.aliases.set(key, configAliases((await this.git.attempt(['show', key])) ?? ''));
		return this.aliases.get(key)!;
	}

	/** Make a pin's commit local, as a reuse does: by the commit, then by its branch. */
	private async fetched(row: RegistryRow) {
		const { git, config } = this;
		const has = async () =>
			(await git.attempt(['cat-file', '-e', `${row.commit}^{commit}`])) !== undefined;
		if (await has()) return true;
		await git.attempt(['fetch', '--quiet', '--no-tags', config.remote, row.commit!]);
		if (!(await has()) && row.branch)
			await git.attempt(['fetch', '--quiet', '--no-tags', config.remote, row.branch]);
		return has();
	}
}

/**
 * What publishing a passed component takes, read against the shared branch's `tip`: every file it
 * imports (relative or through its package's aliases, and the imports of those) must already be
 * on the shared branch, or be an EXISTING component of the list, which is then brought from its
 * pin with the files a publish pushes. Any other import gives the one-line reason not to publish.
 */
export async function publishNeeds(
	git: GitAdapter,
	config: RegistryConfig,
	pass: { entry: RegistryEntry; source: string },
	tip: string
): Promise<PublishNeeds> {
	const { entry, source } = pass;
	const files = await travelling(git, source, entry);
	const own = { component: entry.component, commit: source, files };
	const walk = new ImportWalk(git, config, tip, files);
	const reason = await walk.unit(own);
	return reason ? { reason } : { bring: walk.bring, own };
}
