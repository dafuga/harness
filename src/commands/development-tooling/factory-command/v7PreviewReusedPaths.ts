// Fail-closed materializer for byte-locked reused .svelte components referenced by an accepted receipt
// (e.g. 162500/NeedsYouAnswer/resume-162440 importing ../components/AskAnswerForm.svelte).
// Resolves ONLY from the verified pin's 40-char planCommit (never loose HEAD) and checks expected SHA-256.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

export const PINNED_REUSED_SHA256: Readonly<Record<string, string>> = {
	'packages/reports/src/built/components/AskAnswerForm.svelte':
		'e01218e25df930a9b4fb3995f94156d9e50ff25fee9bec1387d7192fe4515e40'
};

const REL_SVELTE_IMPORT_RE = /import\s+[^'"]+\s+from\s+['"](\.\.?\/[^'"]+\.svelte)['"]/g;
const FULL_SHA_RE = /^[a-f0-9]{40}$/i;

function readPlanCommitFromPin(repoRoot: string, page: string): string | null {
	const pinPath = join(repoRoot, 'output/ember/opus/pins', `${page}.input.json`);
	if (!existsSync(pinPath)) return null;
	try {
		const raw = JSON.parse(readFileSync(pinPath, 'utf8')) as { planCommit?: unknown };
		const sha = typeof raw.planCommit === 'string' ? raw.planCommit.trim() : '';
		return FULL_SHA_RE.test(sha) ? sha : null;
	} catch {
		return null;
	}
}

export function findReusedRelativeSvelteImports(
	files: ReadonlyArray<{ path: string; content: string }>,
	worktreeDir: string,
	shaMap: Readonly<Record<string, string>> = PINNED_REUSED_SHA256
): string[] {
	const emitted = new Set(files.map((f) => f.path.replace(/^\/+/, '')));
	const needed = new Set<string>();
	for (const f of files) {
		const baseDir = posix.dirname(f.path.replace(/^\/+/, ''));
		for (const m of f.content.matchAll(REL_SVELTE_IMPORT_RE)) {
			const relTarget = posix.normalize(posix.join(baseDir, m[1]));
			if (relTarget.startsWith('..') || emitted.has(relTarget)) continue;
			const dst = join(worktreeDir, relTarget);
			if (!existsSync(dst)) {
				needed.add(relTarget);
				continue;
			}
			const expectedSha = shaMap[relTarget]?.toLowerCase();
			if (expectedSha) {
				const actualSha = createHash('sha256').update(readFileSync(dst)).digest('hex');
				if (actualSha !== expectedSha) needed.add(relTarget);
			}
		}
	}
	return [...needed].sort();
}

export function materializePinnedReusedImports(options: {
	repoRoot: string;
	worktreeDir: string;
	page: string;
	files: ReadonlyArray<{ path: string; content: string }>;
	planCommitOverride?: string | null;
	expectedShaByPath?: Readonly<Record<string, string>>;
	readGitFile?: (commit: string, relPath: string) => Buffer;
}): string[] {
	const shaMap = options.expectedShaByPath ?? PINNED_REUSED_SHA256;
	const missing = findReusedRelativeSvelteImports(options.files, options.worktreeDir, shaMap);
	if (missing.length === 0) return [];

	const planCommit = options.planCommitOverride ?? readPlanCommitFromPin(options.repoRoot, options.page);
	if (!planCommit || !FULL_SHA_RE.test(planCommit)) {
		throw new Error(
			`${options.page}: missing or stale reused component(s) [${missing.join(', ')}] and no verified 40-char planCommit in pin (refusing loose HEAD fallback)`
		);
	}
	const reader =
		options.readGitFile ??
		((commit: string, relPath: string) =>
			execFileSync('git', ['-C', options.repoRoot, 'show', `${commit}:${relPath}`], { maxBuffer: 16 * 1024 * 1024 }));
	const materialized: string[] = [];

	for (const relPath of missing) {
		let bytes: Buffer;
		try {
			bytes = reader(planCommit, relPath);
		} catch (err) {
			throw new Error(
				`${options.page}: reused component ${relPath} not found in pinned planCommit ${planCommit.slice(0, 12)}: ${err instanceof Error ? err.message : String(err)}`
			);
		}
		const actualSha = createHash('sha256').update(bytes).digest('hex');
		const expectedSha = shaMap[relPath]?.toLowerCase();
		if (expectedSha && actualSha !== expectedSha) {
			throw new Error(
				`${options.page}: reused component ${relPath} SHA-256 mismatch at ${planCommit.slice(0, 12)} (expected ${expectedSha.slice(0, 12)}, got ${actualSha.slice(0, 12)})`
			);
		}
		const dst = join(options.worktreeDir, relPath);
		mkdirSync(dirname(dst), { recursive: true });
		writeFileSync(dst, bytes);
		materialized.push(relPath);
	}
	return materialized;
}
