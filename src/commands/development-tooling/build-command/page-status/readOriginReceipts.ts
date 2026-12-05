// @harness-uid u_kw7hf3onif
import type { GitAdapter } from '../../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../../core/errors';
import type { BuildPart } from '../buildTask.types';
import { passed } from '../buildTaskWaves';
import { parseLiveReceipt } from '../liveReceipt';
import type { LiveReceipt } from '../liveReceipt.types';
import type { OriginReceipts, PageReceipt } from './pageStatus.types';

const builds = 'refs/harness/origin-builds/';
const mainRef = 'refs/harness/origin-main';

async function fromOrigin(git: GitAdapter, args: string[]) {
	const result = await git.exec(args);
	if (result.code === 0) return result.stdout.toString('utf8').trim();
	throw new ExpectedCliError(`harness build status could not read origin: ${result.stderr.trim()}`);
}

/** The commits origin's heads of one kind stand at now, by ref name below `refs/heads/`. */
async function originHeads(git: GitAdapter) {
	const listed = await fromOrigin(git, [
		...['ls-remote', 'origin'],
		...['refs/heads/main', 'refs/heads/build/*']
	]);
	const rows = listed.split('\n').filter(Boolean);
	return new Map(rows.map((row) => row.split('\t').reverse() as [string, string]));
}

/**
 * Bring origin's receipt branches, published plans and main here, in one fetch. A copy of a
 * branch origin no longer holds is dropped first; no other local ref is ever removed.
 */
async function fetchOrigin(git: GitAdapter) {
	const heads = await originHeads(git);
	const items = [...heads.keys()]
		.filter((ref) => ref.startsWith('refs/heads/build/'))
		.map((ref) => ref.slice('refs/heads/build/'.length));
	const copies = await git.run(['for-each-ref', '--format=%(refname)', builds]);
	const kept = new Set(items.map((item) => builds + item));
	for (const ref of copies.split('\n').filter((ref) => ref && !kept.has(ref)))
		await git.run(['update-ref', '-d', ref]);
	const main = heads.get('refs/heads/main') ?? null;
	await fromOrigin(git, [
		...['fetch', '--quiet', '--no-tags', 'origin'],
		`+refs/heads/build/*:${builds}*`,
		'+refs/harness/build-plans/*:refs/harness/build-plans/*',
		...(main ? [`+refs/heads/main:${mainRef}`] : [])
	]);
	return { main, items: items.sort() };
}

/**
 * Whether origin main holds a passed page: the commit that landed it is on main, or main's file
 * is the one that commit holds, as a squash merge leaves it. Anything missing proves nothing.
 */
async function onMain(git: GitAdapter, page: BuildPart | undefined) {
	if (!page?.landed || !passed(page, 'tester') || !/^[0-9a-f]{4,64}$/.test(page.landed))
		return false;
	if ((await git.exec(['merge-base', '--is-ancestor', page.landed, mainRef])).code === 0)
		return true;
	const blob = (commit: string) =>
		git.attempt(['rev-parse', '--verify', `${commit}:${page.target}`]);
	const landed = await blob(page.landed);
	return landed !== undefined && landed === (await blob(mainRef));
}

async function pageReceipt(
	git: GitAdapter,
	receipt: LiveReceipt,
	main: string | null
): Promise<PageReceipt> {
	const parts = receipt.taskBuild?.parts ?? [];
	const page = parts.find((part) => part.kind === 'page');
	const merged = main !== null && (await onMain(git, page));
	const plan = receipt.taskBuild?.plan;
	return { item: receipt.item, name: receipt.name, ...(plan ? { plan } : {}), parts, merged };
}

/** Every receipt origin holds. A branch whose `build.json` cannot be counted is named, not lost. */
export async function readOriginReceipts(git: GitAdapter): Promise<OriginReceipts> {
	const { main, items } = await fetchOrigin(git);
	const found: OriginReceipts = { branches: items.length, main, count: 0, pages: [], skipped: [] };
	for (const item of items) {
		const data = await git.attempt(['show', `${builds}${item}:build.json`]);
		if (data === undefined) continue;
		const { receipt, problem } = parseLiveReceipt(data);
		const reason =
			problem ?? (receipt!.item === item ? undefined : `holds the receipt of ${receipt!.item}`);
		if (reason) found.skipped.push({ branch: 'build/' + item, reason });
		else {
			found.count += 1;
			if (receipt!.kind === 'page') found.pages.push(await pageReceipt(git, receipt!, main));
		}
	}
	return found;
}
