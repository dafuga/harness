import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkGit } from './checkGit';

export async function buildHub(root: string) {
	const cwd = resolve(root, 'packages/hub');
	const key = checkGit(root, ['rev-parse', 'HEAD']);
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
	for (const args of [
		['run', 'build'],
		['x', '--no-install', 'vite', 'build', '--config', 'tests/units/preview.config.ts']
	]) {
		const worker = Bun.spawn(['bun', ...args], {
			cwd,
			stdout: 'inherit',
			stderr: 'inherit',
			env: { ...process.env, CI: '1' }
		});
		if (await worker.exited) throw Error('Hub build failed');
	}
	if (checkGit(root, ['rev-parse', 'HEAD']) !== key) throw Error('Commit changed while building');
	writeFileSync(stamp, key);
}
