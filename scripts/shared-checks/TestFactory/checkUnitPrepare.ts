import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkGit } from '../checkGit';

const running = new Map<string, Promise<void>>();

/** Not a synchronous spawn: captures and the peer keep running while the build does. */
function build(cwd: string) {
	return new Promise<{ status: number | null; output: string }>((resolve) => {
		const child = spawn('bun', ['run', 'build'], {
			cwd,
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: 30 * 60_000
		});
		let output = '';
		const keep = (chunk: Buffer) => (output = (output + chunk).slice(-4000));
		child.stdout.on('data', keep);
		child.stderr.on('data', keep);
		child.once('error', (error) => resolve({ status: 1, output: error.message }));
		child.once('close', (status) => resolve({ status, output }));
	});
}

const hasBuild = (root: string) => {
	const manifest = join(root, 'package.json');
	return existsSync(manifest) && !!JSON.parse(readFileSync(manifest, 'utf8')).scripts?.build;
};

/** Empty when the checkout has local changes, which a commit alone cannot describe. */
const builtKey = (root: string) =>
	checkGit(root, ['status', '--porcelain']) ? '' : checkGit(root, ['rev-parse', 'HEAD']);

async function prepare(root: string, run: typeof build) {
	// Landings share node_modules with the source checkout, but build outputs are worktree-local.
	const marker = resolve(root, checkGit(root, ['rev-parse', '--git-path', 'harness-built']));
	const key = builtKey(root);
	if (key && existsSync(marker) && readFileSync(marker, 'utf8') === key) return;
	console.error(`Building ${root} before its tests`);
	const result = await run(root);
	if (result.status !== 0)
		throw Error(`bun run build failed in ${root}; no code test ran there:\n${result.output}`);
	writeFileSync(marker, key);
}

/**
 * Packaged, kernel and console tests need the built output. Without it they fail on the changed
 * commit and on main alike, so the gate calls them known and they are never really tested.
 */
export function prepareCheckout(root: string, run = build) {
	if (!hasBuild(root)) return Promise.resolve();
	const active = running.get(root);
	if (active) return active;
	const next = prepare(root, run).finally(() => running.delete(root));
	running.set(root, next);
	return next;
}
