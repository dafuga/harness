import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const svelteWorkspaces = ['packages/desktop', 'packages/hub', 'packages/reports'];
const prepared = new Set<string>();

const sync = (cwd: string) =>
	spawnSync('bun', ['x', 'svelte-kit', 'sync'], { cwd, encoding: 'utf8', timeout: 180000 });

/**
 * A fresh checkout lacks the files SvelteKit generates, and every test that needs them fails for
 * no reason. Write them once per checkout and process, before any test runs.
 */
export function prepareCheckout(root: string, run = sync) {
	if (prepared.has(root)) return;
	for (const workspace of svelteWorkspaces) {
		const cwd = join(root, workspace);
		if (!existsSync(join(cwd, 'svelte.config.js'))) continue;
		const result = run(cwd);
		if (result.status !== 0)
			throw Error(`Cannot prepare ${workspace}: ${result.stderr || result.error?.message}`);
	}
	prepared.add(root);
}
