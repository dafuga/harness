import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const shellFixtureRevisionFile = 'source-revision.txt';

/** Match a prepared browser fixture only to a clean checkout of its source revision. */
export function currentShellRevision(): string | undefined {
	const options = { encoding: 'utf8' } as const;
	const status = spawnSync('git', ['--no-optional-locks', 'status', '--porcelain'], options);
	if (status.status !== 0 || status.stdout.trim()) return;
	const head = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], options);
	if (head.status === 0) return head.stdout.trim();
}

export function hasPreparedShellFixture(home: string, pages: readonly string[]): boolean {
	const folders = pages.map((page) => join(home, page));
	if (
		!folders.length ||
		!folders.every((folder) => existsSync(join(folder, shellFixtureRevisionFile)))
	)
		return false;
	const revision = currentShellRevision();
	return (
		revision !== undefined &&
		pages.every((page) => preparedFor(join(home, page), revision, page === 'catalog'))
	);
}

function preparedFor(folder: string, revision: string, catalog: boolean): boolean {
	try {
		return (
			readFileSync(join(folder, shellFixtureRevisionFile), 'utf8').trim() === revision &&
			existsSync(join(folder, 'page.iife.js')) &&
			existsSync(join(folder, 'page.css')) &&
			(!catalog || existsSync(join(folder, 'preview-data.json')))
		);
	} catch {
		return false;
	}
}
