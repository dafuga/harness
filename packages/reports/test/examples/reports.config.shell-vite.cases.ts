import { vi } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { Plugin, UserConfig } from 'vite';
import type * as ChildProcess from 'node:child_process';

type ChildProcessModule = typeof ChildProcess;

/**
 * Plugin objects in a nested plugin list, skipping the empty entries that conditions leave out.
 * Walks the list as unknown so TypeScript never flattens the recursive PluginOption type.
 */
export function collectPlugins(entries: unknown, found: Plugin[] = []): Plugin[] {
	if (Array.isArray(entries)) {
		for (const entry of entries) collectPlugins(entry, found);
	} else if (typeof entries === 'object' && entries !== null) {
		found.push(entries as Plugin);
	}
	return found;
}

/** Names of the plugins the config lists, with the empty entries that its conditions leave out. */
export function pluginNames(config: UserConfig): string[] {
	return collectPlugins(config.plugins).map((plugin) => plugin.name);
}

/** Runs the media plugin's bundle hook against a stand-in context and returns what it emitted. */
export function mediaEmissions(config: UserConfig): unknown[] {
	const emitted: unknown[] = [];
	const media = collectPlugins(config.plugins).find(
		(plugin) => plugin.name === 'catalog-fixture-media'
	);
	const generate = media?.generateBundle as unknown as (this: unknown) => void;
	generate.call({ emitFile: (file: unknown) => emitted.push(file) });
	return emitted;
}

/** The alias keys a config resolves, and whether each target path exists on disk. */
export function aliasSummary(config: UserConfig) {
	const alias = (config.resolve?.alias ?? {}) as Record<string, string>;
	return {
		aliases: Object.keys(alias).sort(),
		targetsPresent: Object.fromEntries(
			Object.entries(alias).map(([find, target]) => [find, existsSync(target)])
		)
	};
}

/** The SvelteKit modules that catalog sources load at run time, each with its importer. */
export function previewedAppImports(): { module: string; source: string }[] {
	const previewed = /^(components\/.+\.(svelte|ts)|routes\/(.+\/)?\+(page|layout)\.svelte)$/;
	const runtime = /^\s*import\s+(?!type\b)[^'";]*?from\s+['"](\$app\/[a-z]+)['"]/gm;
	return ['reports', 'desktop', 'hub'].flatMap((name) => {
		const root = new URL(`../../../${name}/src/`, import.meta.url);
		return readdirSync(root, { recursive: true, encoding: 'utf8' })
			.filter((path) => previewed.test(path))
			.flatMap((path) =>
				[...readFileSync(new URL(path, root), 'utf8').matchAll(runtime)].map((found) => ({
					module: found[1],
					source: `packages/${name}/src/${path}`
				}))
			);
	});
}

/** Whether a path the config names exists, relative to the reports package. */
export function present(path: string): boolean {
	return existsSync(new URL(`../../${path}`, import.meta.url));
}

/** A bun script that starts a grandchild, records both ids and then never finishes. */
function hangingScript(pidFile: string): string {
	return [
		"import { spawn } from 'node:child_process';",
		"import { appendFileSync } from 'node:fs';",
		"const sleeper = spawn('sleep', ['600'], { stdio: 'ignore' });",
		`appendFileSync(${JSON.stringify(pidFile)}, process.pid + ' ' + sleeper.pid + '\\n');`,
		'setInterval(() => {}, 1000);'
	].join('\n');
}

/** Swaps the catalog's `bun -e buildData` child for one that hangs like a lost browser does. */
export function mockHangingDataChild(pidFile: string): void {
	vi.doMock('node:child_process', async (importOriginal) => {
		const real = await importOriginal<ChildProcessModule>();
		const execFile = (file: string, _args: string[], ...rest: unknown[]) =>
			(real.execFile as (...input: unknown[]) => unknown)(
				file,
				['-e', hangingScript(pidFile)],
				...rest
			);
		return { ...real, execFile };
	});
}

/** Every process id the stand-in children recorded, in start order. */
export function recordedPids(pidFile: string): number[] {
	const recorded = existsSync(pidFile) ? readFileSync(pidFile, 'utf8').trim() : '';
	return recorded.split(/\s+/).filter(Boolean).map(Number);
}

/** Whether a process still exists, polling briefly so a killed process can be reaped. */
export async function alive(pid: number): Promise<boolean> {
	for (let attempt = 0; attempt < 20; attempt++) {
		try {
			process.kill(pid, 0);
		} catch {
			return false;
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	return true;
}

/** Stops whatever the stand-ins left, so a failing run never leaks a process. */
export function stopRecorded(pidFile: string): void {
	for (const pid of recordedPids(pidFile)) {
		try {
			process.kill(pid, 'SIGKILL');
		} catch {
			// Already stopped.
		}
	}
}
