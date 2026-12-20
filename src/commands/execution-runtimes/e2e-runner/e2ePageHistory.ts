import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { PageMetricsTarget } from './e2eRunner.types';
import { namePreviewRows } from './namePreviewRows';

const fileName = 'page-metrics.jsonl';

/** Page-speed history outlives the checkout and container that produced it. */
export function pageHistoryDirectory(home = homedir()): string {
	return join(home, '.local', 'state', 'harness', 'page-speed');
}

/** Measurements belong to a commit, so a checkout with edited files keeps none. */
export function pageMetricsTarget(
	cwd: string,
	suite: string,
	runId: string
): PageMetricsTarget | undefined {
	const git = (...args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8' });
	const head = git('rev-parse', '--verify', 'HEAD');
	const commit = head.stdout?.trim() ?? '';
	if (head.status !== 0 || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(commit)) return undefined;
	if (git('diff', '--quiet', 'HEAD', '--').status !== 0) return undefined;
	return { root: cwd, runId, commit, app: suite.replace(/-.*/, '') };
}

export function pageMetricsArgs(target: PageMetricsTarget | undefined): string[] {
	if (!target) return [];
	return [
		`HARNESS_PAGE_METRICS_FILE=/artifacts/${fileName}`,
		`HARNESS_PAGE_METRICS_RUN=${target.runId}`,
		`HARNESS_PAGE_METRICS_COMMIT=${target.commit}`,
		`HARNESS_PAGE_METRICS_APP=${target.app}`
	].flatMap((value) => ['-e', value]);
}

/** Keep one file per run. Returns its path, or undefined when the suite measured no page. */
export async function savePageHistory(
	artifactsDir: string,
	target: PageMetricsTarget | undefined,
	directory = pageHistoryDirectory(),
	now = new Date()
): Promise<string | undefined> {
	if (!target) return undefined;
	try {
		const recorded = await readFile(join(artifactsDir, fileName), 'utf8');
		const rows = namePreviewRows(recorded, target.root);
		if (!rows) return undefined;
		await mkdir(directory, { recursive: true, mode: 0o700 });
		const stamp = now.toISOString().replace(/[:.]/g, '-');
		const path = join(directory, `${stamp}-${target.runId}.jsonl`);
		await writeFile(path, rows, { mode: 0o600 });
		return path;
	} catch (error) {
		const missing = error instanceof Error && 'code' in error && error.code === 'ENOENT';
		if (!missing) console.error('Page measurements were not kept: ' + String(error));
		return undefined;
	}
}
