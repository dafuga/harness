import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export async function runHubStep(cwd: string, args: string[], label: string): Promise<void> {
	const worker = Bun.spawn(['bun', ...args], {
		cwd,
		stdout: 'inherit',
		stderr: 'inherit',
		env: { ...process.env, CI: '1' }
	});
	if (await worker.exited) throw Error(label + ' failed');
}

/** Write the settings files the Hub and preview builds read; a new checkout has none yet. */
export async function prepareHub(root: string): Promise<void> {
	const cwd = resolve(root, 'packages/hub');
	await runHubStep(cwd, ['run', 'sync:shared'], 'Hub sync:shared');
	if (existsSync(resolve(cwd, '.svelte-kit/tsconfig.json'))) return;
	await runHubStep(cwd, ['x', '--no-install', 'svelte-kit', 'sync'], 'Hub svelte-kit sync');
}
