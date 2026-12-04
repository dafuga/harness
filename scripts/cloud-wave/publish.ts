import { existsSync } from 'node:fs';
import { copyFile, cp, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseWave } from './wave';

/** Commit receipts, tester crops and a bundle of the built commits, then push this branch. */
export async function publishEvidence(root: string, home: string) {
	const state = JSON.parse(await readFile(join(home, 'state.json'), 'utf8')) as {
		wave: unknown;
		base: string;
		startedAt: string;
	};
	const wave = parseWave(JSON.stringify(state.wave));
	const folder = join('output/cloud-waves', wave.name);
	const target = join(root, folder);
	await mkdir(target, { recursive: true });
	for (const name of ['state.json', 'build.json', 'build.err', 'build.exit', 'relay.ndjson'])
		if (existsSync(join(home, name))) await copyFile(join(home, name), join(target, name));
	const tester = join(root, '.cache/harness/part-tester', wave.page);
	if (existsSync(tester)) await cp(tester, join(target, 'part-tester'), { recursive: true });
	const branches = git(root, 'for-each-ref', '--format=%(refname)', 'refs/heads/build/')
		.split('\n')
		.filter((ref) => ref && git(root, 'rev-list', '--count', `${state.base}..${ref}`) !== '0');
	if (branches.length)
		git(root, 'bundle', 'create', join(folder, 'build.bundle'), ...branches, `^${state.base}`);
	git(root, 'add', '-f', folder);
	git(root, 'commit', '-m', `evidence: cloud wave ${wave.name}`, '--', folder);
	const commit = git(root, 'rev-parse', 'HEAD');
	const push = Bun.spawnSync(['git', 'push', 'origin', 'HEAD'], { cwd: root });
	return JSON.stringify({ folder, branches, commit, pushed: push.exitCode === 0 });
}

function git(root: string, ...args: string[]) {
	const result = Bun.spawnSync(['git', ...args], { cwd: root });
	if (result.exitCode !== 0)
		throw new Error(`git ${args[0]} failed: ${result.stderr.toString().slice(-600)}`);
	return result.stdout.toString().trim();
}
