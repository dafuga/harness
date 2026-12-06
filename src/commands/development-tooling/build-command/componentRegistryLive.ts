// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import type { Command } from 'commander';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { shortCommit } from '../../../../packages/reports/src/helpers/strings/shortCommit';
import { ExpectedCliError } from '../../../core/errors';
import { mockRun } from './buildFailureEvidence';
import { buildInventory } from './buildInventory';
import { findRow, packageOf } from './componentRegistry';
import type { RegistryPort } from './componentRegistry.types';
import { registryConfig } from './componentRegistryConfig';
import { gitRegistry } from './componentRegistryGit';
import { markSharedParts, writePlanMarks, type MarkablePlan } from './componentRegistryPlan';
import {
	aliasRefusal,
	aliasRows,
	aliasTargets,
	giveBack,
	releaseReserved
} from './componentRegistryRelease';
import { marksTable, registryTable } from './componentRegistryTable';
import { indexBuiltUnits, landBuiltParts } from './landBuiltParts';

/** The list `harness.build.json` names, as one page reaches it; undefined when it names none. */
function projectList(root: string, page: string) {
	const file = join(root, 'harness.build.json');
	const config = registryConfig(existsSync(file) ? readFileSync(file, 'utf8') : undefined);
	return config && { config, port: gitRegistry(root, config, page) };
}

async function runTracker(root: string, args: string[]) {
	const opts = { cwd: root, timeoutMs: 15_000, maxBuffer: 1024 * 1024 };
	const result = await new BoundedCommandAdapter().run('tracker', args, opts);
	return { code: result.code, stdout: result.stdout.toString('utf8') };
}

const activeRuns = new Set(['queued', 'running', 'verifying', 'observed']);

function hasLiveRun(runs: { code: number; stdout: string }, allowEmpty: boolean) {
	if (runs.code !== 0) return true;
	const list = JSON.parse(runs.stdout) as Array<{ state?: string }>;
	return (allowEmpty && !list.length) || list.some((r) => activeRuns.has(r.state ?? ''));
}

/** Whether `owner` has a live build run in the tracker; returns true on read errors. */
export async function isOwnerPageLive(
	root: string,
	owner: string,
	exec: (args: string[]) => Promise<{ code: number; stdout: string }> = (a) => runTracker(root, a)
): Promise<boolean> {
	try {
		const title = `Build page: ${owner}`;
		const checked = await exec(['check', title, '--json']);
		if (![0, 4, 5].includes(checked.code)) return true;
		const open = (JSON.parse(checked.stdout) as { open?: Array<Record<string, string>> }).open;
		const item = open?.find((row) => row.title === title);
		if (!item?.id || !['open', 'in_progress'].includes(item.status ?? '')) return false;
		const runs = await exec(['runs', '--item', item.id, '--json']);
		return hasLiveRun(runs, item.status === 'in_progress');
	} catch {
		return true;
	}
}

/**
 * The list as a build of `page` reaches it. Bringing an existing component fetches its pin and
 * lands its files on the build branch, as a passed wave is landed. A rehearsal with a mock
 * runner has no list: what a fake worker wrote is never flipped to EXISTING for the project.
 */
export function buildRegistry(root: string, page: string): RegistryPort | undefined {
	const list = mockRun(process.env) ? undefined : projectList(root, page);
	if (!list) return undefined;
	const fetch: RegistryPort['fetch'] = async (row) => {
		await list.port.fetch(row);
		await landBuiltParts(root, [
			{ component: row.component, checkpoint: row.commit!, files: row.files }
		]);
		// The index serves later plans: failing it never undoes what was brought.
		await indexBuiltUnits(root, row.files).catch(() => undefined);
	};
	return { ...list.port, fetch, ownerLive: (owner) => isOwnerPageLive(root, owner) };
}

/** The package of a page: of the route `--target` names, of its registered unit, or the project's. */
async function pagePackage(page: string, target: string | undefined, fallback?: string) {
	if (target) return packageOf(target);
	const known = await buildInventory('page', page).catch(() => undefined);
	const pkg = known?.target?.source ? packageOf(known.target.source) : fallback;
	if (pkg) return pkg;
	throw new ExpectedCliError(
		`The package of ${page} is not known: it has no route yet. Name its route file with --target.`
	);
}

/**
 * Mark a plan run against the project's list and save the marks beside it. Its new shared parts
 * are written to the list as PLANNED, so the next page's plan finds them. Undefined when the
 * project names no list. Returns the marks with their table, for the plan's output.
 */
export async function markPlanRun(
	root: string,
	plan: MarkablePlan & { folder: string },
	target?: string
) {
	const list = projectList(root, plan.name);
	if (!list) return undefined;
	const pkg = await pagePackage(plan.name, target, list.config.package);
	const exists = (path: string) => existsSync(join(root, path));
	const marks = await markSharedParts(list.port, plan, { page: plan.name, package: pkg, exists });
	const file = await writePlanMarks(root, plan.folder, marks);
	const text = `Shared components (${file}; commit it with the plan)\n${marksTable(marks.marks)}`;
	return { file, marks, text };
}

type ListOptions = {
	json?: boolean;
	page?: string;
	alias?: string;
	commit?: string;
	action?: string;
};
type ProjectList = NonNullable<ReturnType<typeof projectList>>;

/** What a list command says of the component a file is: its name and the names plans also give it. */
function fileClaim(file: string, options: ListOptions) {
	const component = posix.basename(file).replace(/\.[^.]+$/, '');
	const names = (options.alias ?? '').split(',').map((name) => name.trim());
	const aliases = names.filter(Boolean);
	return { component, target: file, files: [file], ...(aliases.length ? { aliases } : {}) };
}

/** Add a component a commit already holds to the list as EXISTING, pinned to that commit. */
async function addExisting(root: string, list: ProjectList, file: string, options: ListOptions) {
	const claim = fileClaim(file, options);
	const names = claim.aliases ?? [];
	// A name a plan reserved is given back only by its own page, and only while it is empty.
	const seen = names.length ? await list.port.view(aliasTargets(file, names)) : [];
	const reserved = aliasRows(seen, file, names);
	const refusal = reserved.map((row) => aliasRefusal(row, options.page)).find(Boolean);
	if (refusal) throw new ExpectedCliError(refusal);
	const commit = options.commit ?? (await new GitAdapter(root).run(['rev-parse', 'HEAD']));
	const shared = await list.port.passed({ ...claim, commit });
	const where = `${shared.branch}@${shortCommit(shared.commit)}`;
	const rest = shared.published ? '' : ' (not on the shared branch yet: push that branch)';
	const back = await giveBack(list.port, reserved);
	return [`${claim.component} is EXISTING at ${where}${rest}`, ...back].join('; ');
}

/** Hand a planned or failed component to another page, by compare-and-swap on the row seen. */
async function takePlanned(list: ProjectList, file: string, options: ListOptions) {
	const { component } = fileClaim(file, options);
	const seen = findRow(await list.port.view(), file);
	if (!seen || seen.status === 'EXISTING')
		throw new ExpectedCliError(
			`${component} is not planned: only a PLANNED or failed component changes hands.`
		);
	const claim = { ...fileClaim(file, options), target: seen.target, files: seen.files };
	return (await list.port.plan(claim, seen))
		? `${component} is now PLANNED under ${options.page} (was ${seen.owner}).`
		: `${component} changed while it was read. Run the command again.`;
}

const usage =
	'Use: harness plan shared [list | add <file> | take <file> --page <Page> | release <file> --page <Page>].';

/** The actions that change the list: each names a component file, and take and release a page. */
function changeList(root: string, list: ProjectList, file: string, options: ListOptions) {
	const { action } = options;
	if (action === 'add') return addExisting(root, list, file, options);
	if (action === 'take' && options.page) return takePlanned(list, file, options);
	if (action === 'release' && options.page) return releaseReserved(list.port, file, options.page);
	throw new ExpectedCliError(usage);
}

/** `harness plan shared` in the checkout at `root`: list, add, take or release. */
export async function sharedListIn(
	root: string,
	action = 'list',
	file: string | undefined,
	options: ListOptions
): Promise<string> {
	const list = projectList(root, options.page ?? 'manual');
	if (!list) throw new ExpectedCliError('harness.build.json names no registry branch.');
	if (action === 'list') {
		const rows = await list.port.view();
		return options.json ? JSON.stringify(rows, null, 2) : registryTable(rows, Date.now());
	}
	if (!file) throw new ExpectedCliError(usage);
	return changeList(root, list, file, { ...options, action });
}

/** `harness plan shared`: show the list, add an existing component, take or release a planned one. */
export const sharedList = (
	action: string | undefined,
	file: string | undefined,
	options: ListOptions
) => sharedListIn(process.cwd(), action, file, options);

/** Register `harness plan shared` under the plan command. */
export function registerSharedList(plan: Command) {
	plan
		.command('shared [action] [file]')
		.description(
			'Show the shared-component list, add an existing component, take or release a planned one.'
		)
		.option('--json', 'Print the list as JSON.')
		.option(
			'--page <name>',
			'The page that takes or releases a planned component, or adds an existing one.'
		)
		.option('--alias <names>', 'Other names plans give the component, comma-separated.')
		.option('--commit <sha>', 'The commit that holds the component (default HEAD).')
		.action(async (action: string | undefined, file: string | undefined, options: ListOptions) =>
			console.log(await sharedList(action, file, options))
		);
}
