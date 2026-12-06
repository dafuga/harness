// @harness-uid u_kw7hf3onif
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const svelteKitExtends = '"./.svelte-kit/tsconfig.json"';
const sharedSvelteKitPackages = ['packages/hub', 'packages/reports'];

/** Unique SvelteKit packages affected by `targets` whose `.svelte-kit/tsconfig.json` is missing. */
export function missingSvelteKitPackages(root: string, targets: string[]): string[] {
	const seen = new Set<string>();
	let anyPackage = false;
	for (const target of targets) {
		const match = /^(packages\/[^/]+)\//.exec(target);
		if (!match) continue;
		anyPackage = true;
		seen.add(match[1]);
	}
	if (anyPackage) {
		for (const pkg of sharedSvelteKitPackages) seen.add(pkg);
	}
	return [...seen].filter((pkg) => {
		const config = join(root, pkg, 'tsconfig.json');
		if (!existsSync(config)) return false;
		if (!readFileSync(config, 'utf8').includes(svelteKitExtends)) return false;
		return !existsSync(join(root, pkg, '.svelte-kit/tsconfig.json'));
	});
}

/**
 * Ensure `svelte-kit sync` has generated `.svelte-kit/tsconfig.json` for every affected SvelteKit
 * package in a fresh worktree so local partTesterCheck runs do not fail on missing tsconfig extends.
 */
export async function ensureSvelteKitSync(root: string, targets: string[]): Promise<void> {
	for (const pkg of missingSvelteKitPackages(root, targets)) {
		await run('bun', ['run', 'svelte-kit', 'sync'], { cwd: join(root, pkg), timeout: 120_000 });
	}
}
