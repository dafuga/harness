import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { trustedCheckRemote } from './checkCache';
import { checkGit } from './checkGit';
import { workerMarker } from './checkNucActivation';
import { openCheckSqlite } from './checkSqlite';

export function machine() {
	const home = homedir();
	if (process.platform !== 'darwin') throw new Error('Wrong platform');
	const node = JSON.parse(readFileSync(join(home, '.config/harness/tracker.json'), 'utf8'))
		.node as string;
	return {
		home,
		repo: process.cwd(),
		node,
		platform: String(process.platform),
		ci: process.env.GITHUB_ACTIONS === 'true'
	};
}

export function checkHost(host: ReturnType<typeof machine>) {
	const { home, repo, node, platform, ci } = host;
	if (
		platform !== 'darwin' ||
		!['harbor-mbp-2', 'daniel-primary-mbp'].includes(node) ||
		ci ||
		!trustedCheckRemote(repo) ||
		checkGit(repo, ['remote', 'get-url', '--push', '--all', 'origin']) !==
			checkGit(repo, ['remote', 'get-url', 'origin'])
	)
		throw new Error('Wrong host or origin');
	const state = join(home, '.local/state/harness/shared-checks');
	if (realpathSync(state) !== join(realpathSync(home), '.local/state/harness/shared-checks'))
		throw new Error('Unexpected queue path');
	for (const name of ['exact-worker', 'exact-pull', 'linux-worker']) {
		if (lstatSync(join(state, name), { throwIfNoEntry: false }))
			throw new Error('Conflicting dispatcher');
	}
	return state;
}

export function reserve(state: string, enable: boolean) {
	const file = join(state, 'worker.sqlite');
	const stat = lstatSync(file);
	if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid?.())
		throw new Error('Invalid worker latch');
	const db = openCheckSqlite(
		file,
		enable ? { readwrite: true, create: false } : { readonly: true }
	);
	try {
		db.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE');
		if (enable) return workerMarker(state, () => {}, 'dcnuc3');
		return undefined;
	} finally {
		db.close();
	}
}
