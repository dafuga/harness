import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { shortCommit } from '$reports/helpers/strings/shortCommit';
import { loadMainAncestors, loadNonMainBranchMap, loadNotesMap } from './explorerGitBatch';
import type { LiveProjectPartsSnapshot } from './readLiveProjectParts.types';
import type { PartCommitSummary } from './readPartHistory.types';

export { loadMainAncestors, loadNonMainBranchMap, loadNotesMap };

export const SAFE_PART_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,127}$/;
export const SAFE_SHA_RE = /^[a-f0-9]{7,40}$/i;
export const GIT_UNAVAILABLE_MESSAGE = 'History is only on a computer with the code';
const FULL_SHA_RE = /^[a-f0-9]{40}$/i;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export function tryGit(root: string, args: string[], maxBuffer = 2 * 1024 * 1024): string | null {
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

export function resolveMainRef(root: string): string | null {
	for (const ref of ['refs/heads/main', 'refs/remotes/origin/main', 'HEAD']) {
		if (tryGit(root, ['rev-parse', '--verify', '--quiet', ref])) return ref;
	}
	return null;
}

/** Resolve an internal git ref expression (e.g. `HEAD`, `${sha}^`) to a validated 40-hex SHA. */
export function resolveInternalRef(root: string, ref: string): string | null {
	const full = tryGit(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
	return full && FULL_SHA_RE.test(full) ? full.toLowerCase() : null;
}

/** Resolve a user-supplied commit SHA (7-40 hex chars only) to a validated 40-hex SHA. */
export function resolveCommitSha(root: string, raw: string): string | null {
	return SAFE_SHA_RE.test(raw) ? resolveInternalRef(root, raw) : null;
}

export function parsePrNumber(subject: string): number | null {
	const merge = subject.match(/\bMerge pull request #(\d+)\b/i);
	if (merge) return Number(merge[1]);
	const squash = subject.match(/\(#(\d+)\)\s*$/);
	return squash ? Number(squash[1]) : null;
}

export function isAncestorOf(root: string, sha: string, ref: string): boolean {
	return tryGit(root, ['merge-base', '--is-ancestor', sha, ref]) !== null;
}

export function branchesContaining(root: string, sha: string): string[] {
	const raw = tryGit(root, ['branch', '--format=%(refname:short)', '--contains', sha]);
	if (!raw) return [];
	return raw
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.length > 0 && !line.startsWith('('));
}

export function safeRelativePath(root: string, candidate: string): string | null {
	const full = resolve(root, candidate);
	const rel = relative(root, full).replace(/\\/g, '/');
	if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null;
	return rel;
}

export function resolvePartFiles(
	root: string,
	snapshot: LiveProjectPartsSnapshot,
	part: string
): string[] | null {
	const ui = [...snapshot.pages, ...snapshot.components].find((row) => row.name === part);
	if (ui) {
		const safe = safeRelativePath(root, ui.path);
		return safe ? [safe] : [];
	}
	if (!snapshot.factories.some((row) => row.name === part)) return null;
	const candidates = [
		`designs/factories/${part}`,
		`packages/hub/src/lib/factories/${part}.ts`,
		`packages/reports/src/lib/projects-sessions/hub-home/${part}.ts`
	];
	return candidates
		.filter((rel) => existsSync(join(root, rel)))
		.map((rel) => safeRelativePath(root, rel))
		.filter((rel): rel is string => Boolean(rel));
}

interface RawCommitLine {
	sha: string;
	author: string;
	time: string;
	message: string;
}

function parseLogLine(line: string): RawCommitLine | null {
	const [sha = '', author = '', time = '', message = ''] = line.split('\0');
	return FULL_SHA_RE.test(sha) ? { sha: sha.toLowerCase(), author, time, message } : null;
}

export function hydrateCommitLines(
	root: string,
	mainRef: string | null,
	lines: string[],
	mainSet?: Set<string>
): PartCommitSummary[] {
	const parsed = lines.map(parseLogLine).filter((row): row is RawCommitLine => row !== null);
	if (parsed.length === 0) return [];
	const onMain = mainSet ?? loadMainAncestors(root, mainRef);
	const nonMainShas = parsed.filter((row) => !onMain.has(row.sha)).map((row) => row.sha);
	const branchMap = loadNonMainBranchMap(root, mainRef, nonMainShas);
	const notesMap = loadNotesMap(
		root,
		parsed.map((row) => row.sha)
	);
	return parsed.map((row) => {
		const isMain = onMain.has(row.sha);
		return {
			sha: row.sha,
			shortSha: shortCommit(row.sha),
			message: row.message,
			author: row.author,
			time: row.time,
			branch: isMain ? 'main' : (branchMap.get(row.sha) ?? null),
			isMain,
			pr: parsePrNumber(row.message),
			tests: notesMap.get(row.sha) ?? null
		};
	});
}

export function readGitLog(
	root: string,
	mainRef: string | null,
	options: { revSpec: string; files?: string[]; limit?: number; mainSet?: Set<string> }
): PartCommitSummary[] {
	const limit = Math.max(1, Math.min(options.limit ?? DEFAULT_LIMIT, MAX_LIMIT));
	const args = ['log', '-n', String(limit), '--format=%H%x00%an%x00%aI%x00%s', options.revSpec];
	if (options.files?.length) args.push('--', ...options.files);
	const out = tryGit(root, args);
	return out ? hydrateCommitLines(root, mainRef, out.split('\n'), options.mainSet) : [];
}

export function findNearestOnMain(
	root: string,
	mainRef: string | null,
	files?: string[],
	mainSet?: Set<string>
): PartCommitSummary | null {
	if (!mainRef) return null;
	const exact = files?.length
		? readGitLog(root, mainRef, { revSpec: mainRef, files, limit: 1, mainSet })[0]
		: undefined;
	return exact ?? readGitLog(root, mainRef, { revSpec: mainRef, limit: 1, mainSet })[0] ?? null;
}

export function parseNumstat(raw: string | null) {
	if (!raw) return [];
	return raw
		.split('\n')
		.map((line) => {
			const [a, d, ...rest] = line.split('\t');
			const path = rest.join('\t').trim();
			const binary = a === '-' || d === '-';
			return path
				? { path, added: binary ? 0 : Number(a) || 0, deleted: binary ? 0 : Number(d) || 0, binary }
				: null;
		})
		.filter((row): row is NonNullable<typeof row> => row !== null);
}

export function readGitDiff(root: string, fromSha: string | null, toSha: string, files: string[]) {
	const pathArgs = files.length ? ['--', ...files] : [];
	const mode = fromSha ? ['diff', fromSha, toSha] : ['show', '--format=', toSha];
	const statArgs = [...mode.slice(0, 1), '--numstat', ...mode.slice(1), ...pathArgs];
	const diffArgs = [...mode.slice(0, 1), '-U3', ...mode.slice(1), ...pathArgs];
	const diffRaw = tryGit(root, diffArgs, 4 * 1024 * 1024) ?? '';
	const diffTruncated = diffRaw.length > 200_000;
	return {
		files: parseNumstat(tryGit(root, statArgs)),
		diff: diffTruncated ? diffRaw.slice(0, 200_000) : diffRaw,
		diffTruncated
	};
}
