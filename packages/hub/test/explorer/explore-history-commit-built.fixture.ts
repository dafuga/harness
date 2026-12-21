import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LiveProjectPartsSnapshot } from '../../src/lib/explorer/readLiveProjectParts.types';

const tempDirs: string[] = [];

export function makeTempDir(prefix: string): string {
	const dir = mkdtempSync(join(tmpdir(), prefix));
	tempDirs.push(dir);
	return dir;
}

export function cleanTempDirs(): void {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
}

function git(cwd: string, ...args: string[]): string {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

export function initHistoryRepo() {
	const root = makeTempDir('hub-history-repo-');
	git(root, 'init', '-b', 'main');
	git(root, 'config', 'user.name', 'Test Author');
	git(root, 'config', 'user.email', 'test@example.invalid');
	const pagePath = 'packages/hub/src/built/pages/DemoPage.svelte';
	const compPath = 'packages/hub/src/built/components/DemoCard.svelte';
	mkdirSync(join(root, 'packages/hub/src/built/pages'), { recursive: true });
	mkdirSync(join(root, 'packages/hub/src/built/components'), { recursive: true });
	writeFileSync(join(root, pagePath), '<main>v1</main>\n');
	writeFileSync(join(root, compPath), '<div>card v1</div>\n');
	git(root, 'add', '.');
	git(root, 'commit', '-m', 'feat: initial demo page (#101)');
	const baseSha = git(root, 'rev-parse', 'HEAD');

	writeFileSync(join(root, pagePath), '<main>v2</main>\n<p>more</p>\n');
	git(root, 'add', pagePath);
	git(root, 'commit', '-m', 'fix: update demo copy (#102)');
	const mainSha = git(root, 'rev-parse', 'HEAD');

	git(root, 'checkout', '-b', 'feat/demo-card');
	writeFileSync(join(root, compPath), '<div>card v2</div>\n');
	git(root, 'add', compPath);
	git(root, 'commit', '-m', 'feat: tweak card (#103)');
	const branchSha = git(root, 'rev-parse', 'HEAD');

	git(root, 'checkout', '--detach', baseSha);
	writeFileSync(join(root, pagePath), '<main>orphan</main>\n');
	git(root, 'add', pagePath);
	git(root, 'commit', '-m', 'chore: detached draft');
	const orphanSha = git(root, 'rev-parse', 'HEAD');

	git(root, 'checkout', 'main');
	return { root, pagePath, compPath, baseSha, mainSha, branchSha, orphanSha };
}

export function makeDemoSnapshot(pagePath: string, compPath: string): LiveProjectPartsSnapshot {
	return {
		project: 'Harness',
		source: 'live',
		counts: { pages: 1, components: 2, factories: 1, completeFactories: 0 },
		pages: [
			{
				name: 'DemoPage',
				kind: 'page',
				group: 'pages',
				path: pagePath,
				status: 'Live',
				usedBy: ['/demo']
			}
		],
		components: [
			{
				name: 'DemoCard',
				kind: 'component',
				group: 'demo',
				path: compPath,
				status: 'Source',
				usedBy: ['DemoPage']
			},
			{
				name: 'OrphanCard',
				kind: 'component',
				group: 'demo',
				path: 'packages/hub/src/built/components/OrphanCard.svelte',
				status: 'Source',
				usedBy: []
			}
		],
		factories: [
			{
				name: 'DemoFactory',
				summary: 'Planned demo factory',
				group: 'hub-operations',
				status: 'Design only',
				stepCount: 2,
				usedBy: ['DemoPage']
			}
		]
	};
}

export function speedRow(commit: string, bundleBytes: number, loadMs: number, recordedAt: string) {
	return JSON.stringify({
		version: 1,
		runId: 'r1',
		commit,
		pageId: 'DemoPage',
		device: 'desktop',
		width: 1440,
		height: 900,
		recordedAt,
		bundleBytes,
		loadMs,
		transferBytes: bundleBytes
	});
}
