import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, statfsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { checkGit } from './checkGit';

const workspaces = ['packages/hub', 'packages/reports'];
const manifests = workspaces.map((path) => path + '/package.json');
const UI_TREE_PATHS = [...workspaces, 'packages/desktop', 'package.json', ...manifests];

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

function currentPreview(cwd: string, stamp: string, key: string) {
	return (
		existsSync(stamp) &&
		readFileSync(stamp, 'utf8') === key &&
		existsSync(resolve(cwd, '.cache/unit-preview/preview.js'))
	);
}

function compilePreview(cwd: string) {
	const args = ['x', '--no-install', 'vite', 'build', '--config', 'tests/units/preview.config.ts'];
	return runHubStep(cwd, args, 'Hub preview build');
}

export async function buildPreview(root: string): Promise<void> {
	const cwd = resolve(root, 'packages/hub');
	const key = uiTreeHash(root);
	const stamp = resolve(cwd, '.cache/unit-preview-build');
	if (currentPreview(cwd, stamp, key)) return;
	mkdirSync(resolve(cwd, '.cache'), { recursive: true });
	writeFileSync(stamp, '');
	await compilePreview(cwd);
	writeFileSync(stamp, key);
}

export async function buildHub(root: string) {
	const cwd = resolve(root, 'packages/hub');
	const head = checkGit(root, ['rev-parse', 'HEAD']);
	const key = uiTreeHash(root, head);
	const stamp = resolve(cwd, '.cache/unit-build');
	if (
		currentPreview(cwd, stamp, key) &&
		existsSync(resolve(cwd, '.svelte-kit/cloudflare/_worker.js')) &&
		existsSync(resolve(cwd, '.svelte-kit/output/server/index.js')) &&
		existsSync(resolve(cwd, '.svelte-kit/cloudflare-tmp/manifest.js'))
	)
		return;
	mkdirSync(resolve(cwd, '.cache'), { recursive: true });
	writeFileSync(stamp, '');
	await syncSharedHub(root);
	const app = runHubStep(cwd, ['x', '--no-install', 'vite', 'build'], 'Hub build');
	await Promise.all([app, compilePreview(cwd)]);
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
