// @harness-uid u_dvct6ngzye
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { uiStage } from './factoryRunUiStage';

const names = [
	'svelte',
	'svelte/internal/client',
	'svelte/internal/disclose-version',
	'svelte/internal/flags/legacy'
];

// Only the trusted Svelte runtime is bundled. Candidate imports never reach Bun or the filesystem.
async function bundle() {
	const dir = mkdtempSync(join(tmpdir(), 'ui-runtime-'));
	try {
		const resolve = createRequire(import.meta.url).resolve;
		const client = join(dirname(resolve('svelte/package.json')), 'src/index-client.js');
		const entrypoints = names.map((name, i) => {
			const path = join(dir, 'lib' + i + '.js');
			writeFileSync(path, 'export * from ' + JSON.stringify(i ? resolve(name) : client));
			return path;
		});
		const built = await uiStage('runtime-build', async () => {
			const result = await Bun.build({
				entrypoints,
				target: 'browser',
				format: 'esm',
				splitting: true,
				naming: '[name].[ext]'
			});
			if (!result.success) throw Error();
			return result;
		});
		return await uiStage('runtime-read', async () => {
			const files = new Map<string, string>();
			for (const output of built.outputs) {
				const path = new URL(output.path, 'https://candidate.invalid').pathname;
				files.set(path, await output.text());
			}
			const imports = Object.fromEntries(names.map((name, i) => [name, '/lib' + i + '.js']));
			if (!Object.values(imports).every((path) => files.get(path))) throw Error();
			return { files, imports: JSON.stringify({ imports }) };
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

// Bound retention to one run. Never retain a candidate map, target, page or screenshot.
let current: { run: string; bytes: ReturnType<typeof bundle> } | undefined;
export async function uiRuntime(run: string, modules: Map<string, string>) {
	if (current?.run !== run) current = { run, bytes: bundle() };
	const { files, imports } = await current.bytes;
	for (const [path, body] of files) modules.set(path, body);
	return imports;
}

export function forgetUiRuntime(run: string | undefined) {
	if (current?.run === run) current = undefined;
}
