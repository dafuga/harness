import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, statfsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { checkGit } from './checkGit';

const UI_TREE_PATHS = [
	'packages/hub',
	'packages/reports',
	'packages/desktop',
	'package.json',
	'packages/hub/package.json',
	'packages/reports/package.json'
];

export function uiTreeHash(root: string, ref = 'HEAD'): string {
	const parts = UI_TREE_PATHS.map((p) => {
		try {
			return `${p}:${checkGit(root, ['rev-parse', `${ref}:${p}`])}`;
		} catch {
			return `${p}:missing`;
		}
	});
	return createHash('sha256').update(parts.join('\n')).digest('hex');
}

async function runHubStep(cwd: string, args: string[], label: string): Promise<void> {
	const worker = Bun.spawn(['bun', ...args], {
		cwd,
		stdout: 'inherit',
		stderr: 'inherit',
		env: { ...process.env, CI: '1' }
	});
	if (await worker.exited) throw Error(label + ' failed');
}

// The preview reads the generated config before the parallel Hub build can write it.
export async function ensureHubConfig(root: string): Promise<void> {
	const cwd = resolve(root, 'packages/hub');
	// A deferred component preview starts its socket before Vite creates the cache.
	mkdirSync(resolve(cwd, '.cache'), { recursive: true });
	if (!existsSync(resolve(cwd, '.svelte-kit/tsconfig.json')))
		await runHubStep(cwd, ['x', '--no-install', 'svelte-kit', 'sync'], 'Hub svelte-kit sync');
}

export async function syncSharedHub(root: string): Promise<void> {
	await ensureHubConfig(root);
	await runHubStep(resolve(root, 'packages/hub'), ['run', 'sync:shared'], 'Hub sync:shared');
}

export async function buildPreview(root: string): Promise<void> {
	const cwd = resolve(root, 'packages/hub');
	const key = uiTreeHash(root);
	const stamp = resolve(cwd, '.cache/unit-preview-build');
	if (
		existsSync(stamp) &&
		readFileSync(stamp, 'utf8') === key &&
		existsSync(resolve(cwd, '.cache/unit-preview/preview.js'))
	)
		return;
	mkdirSync(resolve(cwd, '.cache'), { recursive: true });
	writeFileSync(stamp, '');
	await runHubStep(
		cwd,
		['x', '--no-install', 'vite', 'build', '--config', 'tests/units/preview.config.ts'],
		'Hub preview build'
	);
	writeFileSync(stamp, key);
}

export async function buildHub(root: string) {
	const cwd = resolve(root, 'packages/hub');
	const head = checkGit(root, ['rev-parse', 'HEAD']);
	const key = uiTreeHash(root, head);
	const stamp = resolve(cwd, '.cache/unit-build');
	if (
		existsSync(stamp) &&
		readFileSync(stamp, 'utf8') === key &&
		existsSync(resolve(cwd, '.svelte-kit/cloudflare/_worker.js')) &&
		existsSync(resolve(cwd, '.svelte-kit/output/server/index.js')) &&
		existsSync(resolve(cwd, '.svelte-kit/cloudflare-tmp/manifest.js')) &&
		existsSync(resolve(cwd, '.cache/unit-preview/preview.js'))
	)
		return;
	mkdirSync(resolve(cwd, '.cache'), { recursive: true });
	writeFileSync(stamp, '');
	await syncSharedHub(root);
	await Promise.all([
		runHubStep(cwd, ['x', '--no-install', 'vite', 'build'], 'Hub build'),
		runHubStep(
			cwd,
			['x', '--no-install', 'vite', 'build', '--config', 'tests/units/preview.config.ts'],
			'Hub preview build'
		)
	]);
	if (checkGit(root, ['rev-parse', 'HEAD']) !== head) throw Error('Commit changed while building');
	writeFileSync(stamp, key);
	writeFileSync(resolve(cwd, '.cache/unit-preview-build'), key);
}

// Linux tmpfs can exhaust its inode quota even with gigabytes still available.
export function poolTemporaryDirectory(
	root: string,
	storage: { files: number; ffree: number } = statfsSync(tmpdir())
) {
	if (storage.files <= 0 || storage.ffree >= Math.min(1024, storage.files * 0.01)) return;
	const fallback = resolve(root, 'packages/hub/.cache/unit-temp');
	mkdirSync(fallback, { recursive: true, mode: 0o700 });
	return fallback;
}
