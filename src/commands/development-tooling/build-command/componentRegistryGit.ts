// @harness-uid u_kw7hf3onif
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { findRow, mergeAliases, mergeNotes, registryEntry, registryRef } from './componentRegistry';
import type {
	RegistryClaim,
	RegistryConfig,
	RegistryEntry,
	RegistryPort,
	RegistryRow
} from './componentRegistry.types';
import { aliasPublishedComponent, publishComponent } from './componentRegistryPublish';
import { refRows, viewRegistry } from './componentRegistryRead';
import { registryIdentity } from './componentRegistryTip';

/** What git says when a compare-and-swap push finds the ref is not what the writer saw. */
const lost = /stale info|rejected|cannot lock|failed to (lock|update)|already exists/i;

/** The well-known empty tree: a ref's commit holds its entry as its message and no file. */
const emptyTree = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

function mergeClaim(claim: RegistryClaim, prior?: RegistryRow): RegistryClaim {
	if (!prior) return claim;
	const aliases = mergeAliases(prior.aliases, claim.aliases ?? []);
	const crop = claim.crop ?? prior.crop;
	const note = mergeNotes(prior.note, claim.note);
	return {
		...claim,
		...(aliases.length ? { aliases } : {}),
		...(crop ? { crop } : {}),
		...(note ? { note } : {})
	};
}

function aliasedRefEntry(
	seen: RegistryRow,
	alias: string,
	note: string
): RegistryEntry | undefined {
	const aliases = mergeAliases(seen.aliases, [alias]);
	if (aliases.length === (seen.aliases?.length ?? 0)) return undefined;
	const mergedNote = mergeNotes(seen.note, note);
	return {
		...registryEntry.parse(seen),
		aliases,
		...(mergedNote ? { note: mergedNote } : {})
	};
}

/** Write an entry to its ref if the ref is still what `expected` says: absent, or that object. */
async function writeRefEntry(
	git: GitAdapter,
	config: RegistryConfig,
	entry: RegistryEntry,
	expected = ''
) {
	const message = JSON.stringify(registryEntry.parse(entry));
	await git.run(['hash-object', '-t', 'tree', '-w', '--stdin'], { input: '' });
	const commit = await git.run(['commit-tree', emptyTree, '-m', message], {
		env: registryIdentity
	});
	const ref = registryRef(config.refs, entry.target);
	const lease = `--force-with-lease=${ref}:${expected}`;
	const pushed = await git.exec(['push', '--quiet', lease, config.remote, `${commit}:${ref}`]);
	if (pushed.code === 0) return true;
	const refused = pushed.stderr.toString().trim();
	if (lost.test(refused)) return false;
	throw new ExpectedCliError(`The shared-component list refused ${ref}: ${refused}`);
}

async function aliasRefWithRetry(
	ctx: { git: GitAdapter; config: RegistryConfig; at: string },
	seen: RegistryRow,
	patch: { alias: string; note: string }
): Promise<boolean> {
	let current: RegistryRow | undefined = seen;
	const ref = registryRef(ctx.config.refs, seen.target);
	for (let attempt = 1; attempt <= ctx.config.publishTries; attempt++) {
		if (attempt > 1) [current] = await refRows(ctx.git, ctx.config, ref);
		if (!current) {
			const rows = await viewRegistry(ctx.git, ctx.config, [seen.target], ctx.at);
			const published = findRow(rows, seen.target);
			return published && published.from !== 'ref'
				? aliasPublishedComponent(ctx.git, ctx.config, published, patch)
				: false;
		}
		const updated = aliasedRefEntry(current, patch.alias, patch.note);
		if (!updated) return true;
		if (await writeRefEntry(ctx.git, ctx.config, updated, current.oid ?? '')) return true;
	}
	return false;
}

/**
 * The shared-component list in git, with no service of its own: EXISTING entries are a file on
 * the shared branch, read without rebasing onto it, and each PLANNED or failed component is one
 * ref on the remote, written by a compare-and-swap push so the first writer wins on every
 * computer.
 */
class GitRegistry implements RegistryPort {
	private readonly git: GitAdapter;

	constructor(
		root: string,
		private readonly config: RegistryConfig,
		private readonly owner: string,
		private readonly now: () => number
	) {
		this.git = new GitAdapter(root);
	}

	view = (targets: string[] = []) => viewRegistry(this.git, this.config, targets, this.at());

	plan = async (claim: RegistryClaim, seen?: RegistryRow) => {
		const entry = { ...(await this.entry(mergeClaim(claim, seen))), status: 'PLANNED' as const };
		return this.write(entry, seen?.from === 'ref' ? seen.oid : '');
	};

	fetch = async (row: RegistryEntry) => {
		const { remote } = this.config;
		if (!row.commit) throw new ExpectedCliError(`${row.component} is listed without a commit.`);
		if (await this.has(row.commit)) return;
		await this.git.attempt(['fetch', '--quiet', '--no-tags', remote, row.commit]);
		if (!(await this.has(row.commit)) && row.branch)
			await this.git.attempt(['fetch', '--quiet', '--no-tags', remote, row.branch]);
		if (await this.has(row.commit)) return;
		const where = row.branch ?? 'no branch';
		throw new ExpectedCliError(
			`The commit ${row.commit} that pins ${row.component} is not on ${remote} (${where}).`
		);
	};

	passed = async (claim: RegistryClaim) => {
		const { commit } = claim;
		if (!commit) throw new ExpectedCliError(`${claim.component} passed without a commit.`);
		const held = await this.mine(claim.target);
		const entry = {
			...(await this.entry(mergeClaim(claim, held.row))),
			status: 'EXISTING' as const,
			commit
		};
		const { config, git } = this;
		const done = config.publish
			? await publishComponent(git, config, { entry, source: commit })
			: undefined;
		// An import the shared branch would lack: nothing is pushed and the component is not flipped.
		if (done?.reason) throw new ExpectedCliError(done.reason);
		if (done?.published && done.commit) {
			await git.attempt(['push', '--quiet', config.remote, `:${this.ref(claim.target)}`]);
			return { published: true, branch: config.branch, commit: done.commit, tries: done.tries };
		}
		// Unpublished, the pass stands on the component's own ref, pinned to the build's branch.
		if (held.free) await this.write(entry, held.oid);
		return { published: false, branch: entry.branch, commit };
	};

	failed = async (claim: RegistryClaim) => {
		const held = await this.mine(claim.target);
		const evidence = claim.evidence ? { evidence: claim.evidence } : {};
		const entry = {
			...(await this.entry(mergeClaim(claim, held.row))),
			status: 'FAIL' as const,
			...evidence
		};
		if (held.free) await this.write(entry, held.oid);
	};

	alias = (seen: RegistryRow, alias: string, note: string) =>
		seen.from !== 'ref'
			? aliasPublishedComponent(this.git, this.config, seen, { alias, note })
			: aliasRefWithRetry({ git: this.git, config: this.config, at: this.at() }, seen, {
					alias,
					note
				});

	release = async (seen: RegistryRow) => {
		if (seen.from !== 'ref' || !seen.oid) return false;
		const ref = this.ref(seen.target);
		const push = ['push', '--quiet', `--force-with-lease=${ref}:${seen.oid}`];
		const pushed = await this.git.exec([...push, this.config.remote, `:${ref}`]);
		if (pushed.code === 0) return true;
		const refused = pushed.stderr.toString().trim();
		if (lost.test(refused) || /does not exist|unable to delete/i.test(refused)) return false;
		throw new ExpectedCliError(`The shared-component list refused ${ref}: ${refused}`);
	};

	private at = () => new Date(this.now()).toISOString();
	private ref = (target: string) => registryRef(this.config.refs, target);
	private has = async (commit: string) =>
		(await this.git.attempt(['cat-file', '-e', `${commit}^{commit}`])) !== undefined;

	/** What this owner writes of a component, on the branch its checkout is on. */
	private async entry(claim: RegistryClaim) {
		const branch = (await this.git.attempt(['rev-parse', '--abbrev-ref', 'HEAD'])) ?? '';
		return {
			...{ component: claim.component, target: claim.target, files: claim.files },
			...{ owner: this.owner, branch, at: this.at() },
			...(claim.receipt ? { receipt: claim.receipt } : {}),
			...(claim.aliases?.length ? { aliases: claim.aliases } : {}),
			...(claim.crop ? { crop: claim.crop } : {}),
			...(claim.note ? { note: claim.note } : {})
		};
	}

	/** The ref of a component as it is now, and whether this owner may write over it. */
	private async mine(target: string) {
		const [held] = await refRows(this.git, this.config, this.ref(target));
		return { free: !held || held.owner === this.owner, oid: held?.oid, row: held };
	}

	private write = (entry: RegistryEntry, expected = '') =>
		writeRefEntry(this.git, this.config, entry, expected);
}

/**
 * The project's shared-component list as one page's plan or build reaches it. `owner` is that
 * page; `now` gives the time its entries are written at.
 */
export const gitRegistry = (
	root: string,
	config: RegistryConfig,
	owner: string,
	now: () => number = Date.now
): RegistryPort => new GitRegistry(root, config, owner, now);
