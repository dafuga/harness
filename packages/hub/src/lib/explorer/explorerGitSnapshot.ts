import { loadMainAncestors, loadNonMainBranchMap, loadNotesMap } from './explorerGitBatch';
import {
	findGitRoot,
	FULL_SHA_RE,
	mapSnapshotPartFiles,
	readSnapshotHead,
	resolveMainRef,
	tryGit,
	type ExploreGitHead
} from './explorerGitSnapshotFs';
import type { LiveProjectPartsSnapshot } from './readLiveProjectParts.types';
import type { PartCommitSummary } from './readPartHistory.types';

export type { ExploreGitHead };

const RECORD_SEP = '\x1e';
const DEFAULT_MAX_COMMITS = 10;
const BATCH_LOG_LIMIT = 400;
const LOG_FMT = '%H%x00%h%x00%an%x00%aI%x00%s';

export interface ExploreGitPartSnapshot {
	files: string[];
	commits: PartCommitSummary[];
}

export interface ExploreGitSnapshot {
	head: ExploreGitHead | null;
	parts: Record<string, ExploreGitPartSnapshot>;
}

interface SnapshotCollector {
	rawLinesBySha: Map<string, string>;
	commitsByPart: Map<string, string[]>;
	maxCommits: number;
}

function parsePrNumber(subject: string): number | null {
	const merge = subject.match(/\bMerge pull request #(\d+)\b/i);
	if (merge) return Number(merge[1]);
	const squash = subject.match(/\(#(\d+)\)\s*$/);
	return squash ? Number(squash[1]) : null;
}

function buildFileIndex(partFiles: Map<string, string[]>) {
	const exact = new Map<string, string[]>();
	const prefixes: Array<{ prefix: string; part: string }> = [];
	for (const [part, files] of partFiles) {
		for (const file of files) {
			const clean = file.replace(/\/+$/, '');
			exact.set(clean, [...(exact.get(clean) ?? []), part]);
			if (clean.startsWith('designs/factories/')) prefixes.push({ prefix: `${clean}/`, part });
		}
	}
	return { exact, prefixes };
}

function matchingParts(path: string, index: ReturnType<typeof buildFileIndex>): Set<string> {
	const hits = new Set<string>(index.exact.get(path) ?? []);
	for (const { prefix, part } of index.prefixes) {
		if (path.startsWith(prefix)) hits.add(part);
	}
	return hits;
}

function recordCommitLine(rawLine: string, parts: Set<string>, collector: SnapshotCollector) {
	const sha = rawLine.split('\0')[0]?.trim().toLowerCase();
	if (!sha || !FULL_SHA_RE.test(sha)) return;
	if (!collector.rawLinesBySha.has(sha)) collector.rawLinesBySha.set(sha, rawLine);
	for (const part of parts) {
		const list = collector.commitsByPart.get(part) ?? [];
		if (list.length < collector.maxCommits && !list.includes(sha)) {
			list.push(sha);
			collector.commitsByPart.set(part, list);
		}
	}
}

function scanBatchLog(
	gitRoot: string,
	index: ReturnType<typeof buildFileIndex>,
	collector: SnapshotCollector
) {
	const args = [
		'log',
		'-n',
		String(BATCH_LOG_LIMIT),
		'--abbrev=7',
		'--name-only',
		`--format=${RECORD_SEP}${LOG_FMT}`,
		'HEAD'
	];
	const out = tryGit(gitRoot, args, 16 * 1024 * 1024);
	if (!out) return;
	for (const chunk of out.split(RECORD_SEP)) {
		const [header, ...paths] = chunk.split('\n').filter(Boolean);
		if (!header) continue;
		const touched = new Set<string>();
		for (const file of paths) {
			for (const part of matchingParts(file.trim(), index)) touched.add(part);
		}
		if (touched.size > 0) recordCommitLine(header, touched, collector);
	}
}

function backfillMissingParts(
	gitRoot: string,
	partFiles: Map<string, string[]>,
	collector: SnapshotCollector
) {
	for (const [part, files] of partFiles) {
		if (!files.length || (collector.commitsByPart.get(part)?.length ?? 0) > 0) continue;
		const args = [
			'log',
			'-n',
			String(collector.maxCommits),
			'--abbrev=7',
			`--format=${LOG_FMT}`,
			'HEAD',
			'--',
			...files
		];
		const out = tryGit(gitRoot, args);
		if (!out) continue;
		for (const line of out.split('\n')) {
			if (line.trim()) recordCommitLine(line, new Set([part]), collector);
		}
	}
}

function hydrateLines(
	gitRoot: string,
	mainRef: string | null,
	lines: string[],
	mainSet: Set<string>
): PartCommitSummary[] {
	const parsed = lines
		.map((line) => {
			const [sha = '', shortSha = '', author = '', time = '', message = ''] = line.split('\0');
			return FULL_SHA_RE.test(sha)
				? { sha: sha.toLowerCase(), shortSha: shortSha.toLowerCase(), author, time, message }
				: null;
		})
		.filter((row): row is NonNullable<typeof row> => row !== null);
	const nonMain = parsed.filter((r) => !mainSet.has(r.sha)).map((r) => r.sha);
	const branchMap = loadNonMainBranchMap(gitRoot, mainRef, nonMain);
	const notesMap = loadNotesMap(
		gitRoot,
		parsed.map((r) => r.sha)
	);
	return parsed.map((row) => {
		const isMain = mainSet.has(row.sha);
		return {
			sha: row.sha,
			shortSha: row.shortSha,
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

/** Build a deploy-time git snapshot (head + per-part recent commits, no author emails). */
export function buildExploreGitSnapshot(
	startDir: string,
	snapshot: LiveProjectPartsSnapshot,
	maxCommitsPerPart = DEFAULT_MAX_COMMITS
): ExploreGitSnapshot | null {
	const gitRoot = findGitRoot(startDir);
	if (!gitRoot) return null;
	const mainRef = resolveMainRef(gitRoot);
	const mainSet = loadMainAncestors(gitRoot, mainRef);
	const partFiles = mapSnapshotPartFiles(gitRoot, snapshot);
	const collector: SnapshotCollector = {
		rawLinesBySha: new Map(),
		commitsByPart: new Map(),
		maxCommits: Math.max(1, Math.min(maxCommitsPerPart, 25))
	};
	scanBatchLog(gitRoot, buildFileIndex(partFiles), collector);
	backfillMissingParts(gitRoot, partFiles, collector);
	const bySha = new Map(
		hydrateLines(gitRoot, mainRef, [...collector.rawLinesBySha.values()], mainSet).map((e) => [
			e.sha,
			e
		])
	);
	const parts: Record<string, ExploreGitPartSnapshot> = {};
	for (const [part, files] of partFiles) {
		const commits = (collector.commitsByPart.get(part) ?? [])
			.map((sha) => bySha.get(sha))
			.filter((entry): entry is PartCommitSummary => Boolean(entry));
		parts[part] = { files, commits };
	}
	return { head: readSnapshotHead(gitRoot, mainRef), parts };
}
