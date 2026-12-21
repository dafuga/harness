// @harness-uid u_mrt5j3ty2a
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin, type UserConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { execFile, execFileSync } from 'node:child_process';
import {
	currentShellRevision,
	shellFixtureRevisionFile
} from '../../../tests/e2e/support/shellFixtureRevision';
// One page of the shell fixture as one script and one stylesheet: the shell alone over a made-up
// history, with no server, no index and no build of the application behind it. The run that
// builds it names the page and a directory of its own.
const page = process.env.SHELL_FIXTURE_PAGE ?? 'navbar';
// The catalog host installs these sheets for the selected app. Route imports must not spread
// one app's global styles across all three apps in the shared fixture bundle. Inline reads stay.
const contextStyles: Plugin = {
	name: 'catalog-context-styles',
	enforce: 'pre',
	resolveId(source) {
		if (/\/lib\/styles\/(?:base(?:-[23])?|gallery(?:-2)?|workspace|design|hub)\.css$/.test(source))
			return '\0catalog-context-styles';
		return null;
	},
	load(id) {
		return id === '\0catalog-context-styles' ? '' : null;
	}
};
export default defineConfig(async (): Promise<UserConfig> => {
	const revisionStamp = fixtureRevision();
	const data = page === 'catalog' ? await loadCatalogData() : '';
	return {
		define: {
			'process.env.NODE_ENV': JSON.stringify('production'),
			...(data ? { __COMPONENT_PREVIEW_DATA__: data } : {})
		},
		plugins: [page === 'catalog' && contextStyles, fixtureMedia(data), revisionStamp, svelte()],
		resolve: ['components', 'catalog', 'outgoing', 'prototype'].includes(page)
			? {
					alias: {
						'$app/environment': fileURLToPath(
							new URL('../../../tests/e2e/support/shell/hubEnvironment.ts', import.meta.url)
						),
						'$app/forms': fileURLToPath(
							new URL('../../../tests/e2e/support/shell/hubForms.ts', import.meta.url)
						),
						'$app/navigation': fileURLToPath(
							new URL(
								'../../../tests/e2e/support/component-previews/router.svelte.ts',
								import.meta.url
							)
						),
						'$app/state': fileURLToPath(
							new URL(
								'../../../tests/e2e/support/component-previews/router.svelte.ts',
								import.meta.url
							)
						),
						$desktop: fileURLToPath(new URL('../../../../desktop/src', import.meta.url)),
						$hub: fileURLToPath(new URL('../../../../hub/src', import.meta.url)),
						$shared: fileURLToPath(new URL('../../components', import.meta.url)),
						$reports: fileURLToPath(new URL('../..', import.meta.url)),
						'$app/paths': fileURLToPath(
							new URL('../../../tests/e2e/support/shell/hubPaths.ts', import.meta.url)
						)
					}
				}
			: undefined,
		publicDir: false,
		logLevel: 'warn',
		build: {
			outDir: process.env.SHELL_FIXTURE_OUT ?? `output/shell-fixture/${page}`,
			emptyOutDir: true,
			cssCodeSplit: false,
			lib: {
				entry: `tests/e2e/support/shell/${page}Entry.ts`,
				formats: ['iife'],
				name: 'ShellFixture',
				fileName: 'page'
			}
		}
	};
});

/** Bun resolves the source snapshot's generated workspace aliases before Vite has a config. */
async function loadCatalogData(): Promise<string> {
	const source = fileURLToPath(
		new URL('../../../tests/e2e/support/component-previews/buildData.ts', import.meta.url)
	);
	const script = `import { buildData } from ${JSON.stringify(source)}; process.stdout.write(JSON.stringify(await buildData()));`;
	// buildData drives headless Chromium. A browser that dies unseen leaves the child waiting
	// forever, so each attempt has a deadline and one retry absorbs a single browser crash.
	const deadline = Number(process.env.SHELL_FIXTURE_DATA_TIMEOUT_MS ?? 150_000);
	try {
		return await runDataChild(script, deadline);
	} catch (error) {
		console.error(`[shell-fixture] catalog data failed once, retrying: ${String(error)}`);
		return runDataChild(script, deadline);
	}
}

/** One `bun -e` run whose whole process tree is killed when it outlives the deadline. */
function runDataChild(script: string, deadline: number): Promise<string> {
	return new Promise((resolve, reject) => {
		let expired = false;
		const child = execFile(
			'bun',
			['-e', script],
			{ encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
			(error, stdout, stderr) => {
				clearTimeout(timer);
				if (expired)
					reject(
						new Error(
							`Catalog preview data (bun -e buildData) did not finish within ${deadline} ms; its process tree was killed.\n${stderr}`
						)
					);
				else if (error) reject(error);
				else resolve(stdout);
			}
		);
		const timer = setTimeout(() => {
			expired = true;
			for (const pid of processTree(child.pid)) {
				try {
					process.kill(pid, 'SIGKILL');
				} catch {
					// Already stopped.
				}
			}
		}, deadline);
	});
}

/** The process and its descendants, deepest first. Bun rejoins its parent's group, so no group kill. */
function processTree(root: number | undefined): number[] {
	if (!root) return [];
	const table = execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' });
	const children = new Map<number, number[]>();
	for (const line of table.trim().split('\n')) {
		const [pid, parent] = line.trim().split(/\s+/).map(Number);
		children.set(parent, [...(children.get(parent) ?? []), pid]);
	}
	const visit = (pid: number): number[] => [...(children.get(pid) ?? []).flatMap(visit), pid];
	return visit(root);
}

function fixtureRevision(): Plugin | false {
	if (process.env.SHELL_FIXTURE_OUT) return false;
	const revision = currentShellRevision();
	if (!revision) return false;
	return {
		name: 'shell-fixture-revision',
		generateBundle() {
			if (currentShellRevision() === revision)
				this.emitFile({ type: 'asset', fileName: shellFixtureRevisionFile, source: revision });
		}
	};
}

/** Publish the original sealed bytes with the bundle, for its media router and admission check. */
function fixtureMedia(data: string): Plugin {
	return {
		name: 'catalog-fixture-media',
		generateBundle() {
			if (data) this.emitFile({ type: 'asset', fileName: 'preview-data.json', source: data });
		}
	};
}
