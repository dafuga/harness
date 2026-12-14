import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
	materializePinnedReusedImports,
	PINNED_REUSED_SHA256
} from '../src/commands/development-tooling/factory-command/v7PreviewReusedPaths';

const tempDirs: string[] = [];
function makeWorktree(): string {
	const dir = mkdtempSync(join(tmpdir(), 'v7-reused-'));
	tempDirs.push(dir);
	return dir;
}

afterEach(() => {
	while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

const NEEDS_YOU_PAGE_FILES = [
	{
		path: 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte',
		content: "<script lang='ts'>\nimport AskAnswerForm from '../components/AskAnswerForm.svelte';\n</script>"
	}
];

describe('v7PreviewReusedPaths (fail-closed byte-locked reused component materialization)', () => {
	test('materializes exact AskAnswerForm.svelte from verified planCommit 09ed8f4570909 with exact SHA-256 and fabricates no .types.ts', () => {
		const wt = makeWorktree();
		const planCommit = '09ed8f4570909c9682d14f28bf6e419d3946f9a1';
		const out = materializePinnedReusedImports({
			repoRoot: process.cwd(),
			worktreeDir: wt,
			page: 'NeedsYouAnswer',
			files: NEEDS_YOU_PAGE_FILES,
			planCommitOverride: planCommit
		});
		expect(out).toEqual(['packages/reports/src/built/components/AskAnswerForm.svelte']);
		const written = readFileSync(join(wt, 'packages/reports/src/built/components/AskAnswerForm.svelte'));
		const actualSha = createHash('sha256').update(written).digest('hex');
		expect(actualSha).toBe(PINNED_REUSED_SHA256['packages/reports/src/built/components/AskAnswerForm.svelte']);
		expect(existsSync(join(wt, 'packages/reports/src/built/components/AskAnswerForm.types.ts'))).toBe(false);
	});

	test('verifies locked bytes even when a stale AskAnswerForm.svelte already exists in worktreeDir', () => {
		const wt = makeWorktree();
		const stalePath = join(wt, 'packages/reports/src/built/components/AskAnswerForm.svelte');
		mkdirSync(dirname(stalePath), { recursive: true });
		writeFileSync(stalePath, '<script>stale older copy</script>', 'utf8');

		const out = materializePinnedReusedImports({
			repoRoot: process.cwd(),
			worktreeDir: wt,
			page: 'NeedsYouAnswer',
			files: NEEDS_YOU_PAGE_FILES,
			planCommitOverride: '09ed8f4570909c9682d14f28bf6e419d3946f9a1'
		});
		expect(out).toEqual(['packages/reports/src/built/components/AskAnswerForm.svelte']);
		const actualSha = createHash('sha256').update(readFileSync(stalePath)).digest('hex');
		expect(actualSha).toBe(PINNED_REUSED_SHA256['packages/reports/src/built/components/AskAnswerForm.svelte']);
	});

	test('fails closed on SHA-256 mismatch (never writes mismatched file)', () => {
		const wt = makeWorktree();
		expect(() =>
			materializePinnedReusedImports({
				repoRoot: process.cwd(),
				worktreeDir: wt,
				page: 'NeedsYouAnswer',
				files: NEEDS_YOU_PAGE_FILES,
				planCommitOverride: '09ed8f4570909c9682d14f28bf6e419d3946f9a1',
				readGitFile: () => Buffer.from('<script>tampered</script>')
			})
		).toThrow(/SHA-256 mismatch/);
		expect(existsSync(join(wt, 'packages/reports/src/built/components/AskAnswerForm.svelte'))).toBe(false);
	});

	test('fails closed when planCommit is missing or file is absent at planCommit (never falls back to HEAD)', () => {
		const wt = makeWorktree();
		expect(() =>
			materializePinnedReusedImports({
				repoRoot: process.cwd(),
				worktreeDir: wt,
				page: 'UnknownPageWithNoPin',
				files: NEEDS_YOU_PAGE_FILES
			})
		).toThrow(/refusing loose HEAD fallback/);

		expect(() =>
			materializePinnedReusedImports({
				repoRoot: process.cwd(),
				worktreeDir: wt,
				page: 'NeedsYouAnswer',
				files: NEEDS_YOU_PAGE_FILES,
				planCommitOverride: '09ed8f4570909c9682d14f28bf6e419d3946f9a1',
				readGitFile: () => {
					throw new Error('path not in commit');
				}
			})
		).toThrow(/not found in pinned planCommit/);
	});
});
