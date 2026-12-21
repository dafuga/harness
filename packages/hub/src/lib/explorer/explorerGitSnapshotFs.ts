import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { LiveProjectPartsSnapshot } from './readLiveProjectParts.types';

export const FULL_SHA_RE = /^[a-f0-9]{40}$/i;

export interface ExploreGitHead {
	commit: string;
	branch: string | null;
}

export function tryGit(root: string, args: string[], maxBuffer = 4 * 1024 * 1024): string | null {
	try {
		return execFileSync('git', args, {
			cwd: root,
			encoding: 'utf8',
			maxBuffer,
			stdio: ['ignore', 'pipe', 'ignore']
		}).trimEnd();
	} catch {
		return null;
	}
}

export function findGitRoot(startDir: string): string | null {
	let dir = resolve(startDir);
	for (let i = 0; i < 6; i++) {
		if (existsSync(join(dir, '.git'))) return dir;
		const parent = resolve(dir, '..');
		if (parent === dir) break;
		dir = parent;
	}
	return null;
}

const MAIN_REFS = new Set(['refs/heads/main', 'refs/remotes/origin/main']);

export function isMainRef(ref: string | null): boolean {
	return ref !== null && MAIN_REFS.has(ref);
}

export function resolveMainRef(root: string): string | null {
	const hasLocal = Boolean(tryGit(root, ['rev-parse', '--verify', '--quiet', 'refs/heads/main']));
	const hasOrigin = Boolean(
		tryGit(root, ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main'])
	);
	if (hasLocal && hasOrigin) {
		const originInLocal =
			tryGit(root, [
				'merge-base',
				'--is-ancestor',
				'refs/remotes/origin/main',
				'refs/heads/main'
			]) !== null;
		return originInLocal ? 'refs/heads/main' : 'refs/remotes/origin/main';
	}
	for (const ref of ['refs/heads/main', 'refs/remotes/origin/main', 'HEAD']) {
		if (tryGit(root, ['rev-parse', '--verify', '--quiet', ref])) return ref;
	}
	return null;
}

export function readSnapshotHead(gitRoot: string, mainRef: string | null): ExploreGitHead | null {
	const full = tryGit(gitRoot, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
	if (!full || !FULL_SHA_RE.test(full)) return null;
	const rawBranch = tryGit(gitRoot, ['branch', '--show-current'])?.trim();
	const branch = rawBranch || (isMainRef(mainRef) ? 'main' : null);
	return { commit: full.toLowerCase(), branch };
}

function safeRel(root: string, candidate: string): string | null {
	const rel = relative(root, resolve(root, candidate)).replace(/\\/g, '/');
	return rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : null;
}

function partFilesFor(root: string, snapshot: LiveProjectPartsSnapshot, part: string): string[] {
	const ui = [...snapshot.pages, ...snapshot.components].find((row) => row.name === part);
	if (ui) {
		const rel = safeRel(root, ui.path);
		return rel ? [rel] : [];
	}
	return [
		`designs/factories/${part}`,
		`packages/hub/src/lib/factories/${part}.ts`,
		`packages/reports/src/lib/projects-sessions/hub-home/${part}.ts`
	]
		.filter((rel) => existsSync(join(root, rel)))
		.map((rel) => safeRel(root, rel))
		.filter((rel): rel is string => Boolean(rel));
}

export function mapSnapshotPartFiles(
	gitRoot: string,
	snapshot: LiveProjectPartsSnapshot
): Map<string, string[]> {
	const names = [...snapshot.pages, ...snapshot.components, ...snapshot.factories].map(
		(p) => p.name
	);
	return new Map(names.map((name) => [name, partFilesFor(gitRoot, snapshot, name)]));
}
