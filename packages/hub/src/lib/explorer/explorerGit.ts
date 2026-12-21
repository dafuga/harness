import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { shortCommit } from '$reports/helpers/strings/shortCommit';
import type { LiveProjectPartsSnapshot } from './readLiveProjectParts.types';
import type { PartCommitSummary, PartCommitTestResult } from './readPartHistory.types';

export const SAFE_PART_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,127}$/;
export const SAFE_SHA_RE = /^[a-f0-9]{7,40}$/i;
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

export function resolveCommitSha(root: string, raw: string): string | null {
	if (!SAFE_SHA_RE.test(raw)) return null;
	const full = tryGit(root, ['rev-parse', '--verify', '--quiet', `${raw}^{commit}`]);
	return full && /^[a-f0-9]{40}$/i.test(full) ? full.toLowerCase() : null;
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

function toCount(value: unknown): number {
	return typeof value === 'number' && value >= 0 ? Math.trunc(value) : 0;
}

function resolveTestStatus(
	raw: unknown,
	passed: number,
	failed: number,
	total: number
): PartCommitTestResult['status'] {
	if (raw === 'failed' || failed > 0) return 'failed';
	if (raw === 'passed' || (total > 0 && passed === total)) return 'passed';
	return 'unknown';
}

export function readCommitTests(root: string, sha: string): PartCommitTestResult | null {
	const raw = tryGit(root, ['notes', '--ref=refs/notes/harness', 'show', sha]);
	if (!raw) return null;
	try {
		const data = JSON.parse(raw) as Record<string, unknown>;
		const passed = toCount(data.passed);
		const failed = toCount(data.failed);
		const total =
			typeof data.total === 'number' && data.total >= 0 ? toCount(data.total) : passed + failed;
		if (total === 0 && data.status !== 'passed' && data.status !== 'failed') return null;
		const status = resolveTestStatus(data.status, passed, failed, total);
		return { total, passed, failed, status, source: 'git-notes' };
	} catch {
		return null;
	}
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

export function formatCommitEntry(
	root: string,
	mainRef: string | null,
	line: string
): PartCommitSummary | null {
	const [sha = '', author = '', time = '', message = ''] = line.split('\0');
	if (!/^[a-f0-9]{40}$/i.test(sha)) return null;
	const isMain = mainRef ? isAncestorOf(root, sha, mainRef) : false;
	const branch = isMain ? 'main' : (branchesContaining(root, sha)[0] ?? null);
	return {
		sha,
		shortSha: shortCommit(sha),
		message,
		author,
		time,
		branch,
		isMain,
		pr: parsePrNumber(message),
		tests: readCommitTests(root, sha)
	};
}

export function readGitLog(
	root: string,
	mainRef: string | null,
	options: { revSpec: string; files?: string[]; limit?: number }
): PartCommitSummary[] {
	const limit = Math.max(1, Math.min(options.limit ?? DEFAULT_LIMIT, MAX_LIMIT));
	const args = ['log', '-n', String(limit), '--format=%H%x00%an%x00%aI%x00%s', options.revSpec];
	if (options.files?.length) args.push('--', ...options.files);
	const out = tryGit(root, args);
	if (!out) return [];
	return out
		.split('\n')
		.map((line) => formatCommitEntry(root, mainRef, line))
		.filter((row): row is PartCommitSummary => row !== null);
}

export function findNearestOnMain(
	root: string,
	mainRef: string | null,
	files?: string[]
): PartCommitSummary | null {
	if (!mainRef) return null;
	const exact = files?.length
		? readGitLog(root, mainRef, { revSpec: mainRef, files, limit: 1 })[0]
		: undefined;
	return exact ?? readGitLog(root, mainRef, { revSpec: mainRef, limit: 1 })[0] ?? null;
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
