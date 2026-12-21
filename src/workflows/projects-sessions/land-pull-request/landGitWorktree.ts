import {
	cpSync,
	existsSync,
	mkdtempSync,
	readdirSync,
	realpathSync,
	rmSync,
	symlinkSync
} from 'node:fs';
import { hostname, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import type { GitExec } from './landPullRequest.types';

const shaSchema = z.string().regex(/^[a-f0-9]{40}$/);

export async function createCleanWorktree(
	git: GitExec,
	cwd: string,
	commit: string
): Promise<string> {
	const dir = mkdtempSync(join(realpathSync(tmpdir()), 'harness-land-'));
	try {
		await git(['worktree', 'add', '--detach', dir, commit]);
		linkWorkspaceArtifacts(cwd, dir);
		return dir;
	} catch (error) {
		rmSync(dir, { recursive: true, force: true });
		throw error;
	}
}

function linkWorkspaceArtifacts(sourceRoot: string, worktree: string): void {
	const rootModules = join(sourceRoot, 'node_modules');
	const targetModules = join(worktree, 'node_modules');
	if (existsSync(rootModules) && !existsSync(targetModules)) {
		symlinkSync(rootModules, targetModules, 'dir');
	}
	const packagesDir = join(sourceRoot, 'packages');
	if (!existsSync(packagesDir)) return;
	for (const entry of readdirSync(packagesDir)) {
		const srcKit = join(packagesDir, entry, '.svelte-kit');
		const dstPkg = join(worktree, 'packages', entry);
		const dstKit = join(dstPkg, '.svelte-kit');
		if (existsSync(srcKit) && existsSync(dstPkg) && !existsSync(dstKit)) {
			// Copy as a real directory so trailing-slash **/.svelte-kit/ .gitignore rules ignore it.
			cpSync(srcKit, dstKit, { recursive: true });
		}
	}
}

export async function removeCleanWorktree(git: GitExec, worktree: string): Promise<void> {
	await git(['worktree', 'remove', '--force', worktree]).catch(() => {});
	rmSync(worktree, { recursive: true, force: true });
}

export async function checkAncestor(
	git: GitExec,
	ancestor: string,
	descendant: string,
	dir?: string
): Promise<boolean> {
	try {
		await git(['merge-base', '--is-ancestor', ancestor, descendant], dir);
		return true;
	} catch {
		return false;
	}
}

export async function rebaseIfNeeded(
	git: GitExec,
	worktree: string,
	base: string
): Promise<{ head: string; rebased: boolean }> {
	const current = shaSchema.parse(await git(['rev-parse', 'HEAD'], worktree));
	await git(['cat-file', '-e', `${base}^{commit}`], worktree).catch(() =>
		git(['fetch', '--no-tags', 'origin', base], worktree)
	);
	if (await checkAncestor(git, base, current, worktree)) return { head: current, rebased: false };
	try {
		await git(['rebase', base], worktree);
	} catch (error) {
		await git(['rebase', '--abort'], worktree).catch(() => {});
		throw error;
	}
	return { head: shaSchema.parse(await git(['rev-parse', 'HEAD'], worktree)), rebased: true };
}

export async function pushRebasedHead(
	git: GitExec,
	worktree: string,
	headRefName: string,
	expectedOid: string
): Promise<void> {
	const head = shaSchema.parse(await git(['rev-parse', 'HEAD'], worktree));
	if (head === expectedOid) return;
	await git(
		[
			'push',
			`--force-with-lease=refs/heads/${headRefName}:${expectedOid}`,
			'origin',
			`${head}:refs/heads/${headRefName}`
		],
		worktree
	);
}

export async function buildDiffSummary(
	git: GitExec,
	worktree: string,
	base: string,
	head: string
): Promise<string> {
	const stat = await git(['diff', '--stat', base, head], worktree).catch(() => '');
	const patch = await git(['diff', '--unified=1', '--no-color', base, head], worktree).catch(
		() => ''
	);
	const excerpt = patch.length > 1200 ? `${patch.slice(0, 1200)}\n... [truncated]` : patch;
	return [stat, excerpt].filter(Boolean).join('\n');
}

export async function resolveDefaultActor(git: GitExec): Promise<string> {
	const envActor = process.env.HARNESS_LAND_BY ?? process.env.TRACKER_ACTOR;
	if (envActor?.trim()) return envActor.trim();
	const gitName = await git(['config', '--get', 'user.name']).catch(() => '');
	if (gitName) return `${gitName}@${hostname()}`;
	return `${userInfo().username}@${hostname()}`;
}
