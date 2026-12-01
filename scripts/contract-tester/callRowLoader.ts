import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CallJob } from './callRowSchema.types';
import type { Exports, RowLoader } from './callRowWorker.types';

/** A line the worker writes once every module the row names is loaded. */
export const CALL_LOADED_MARK = '\u0001harness-call-loaded\u0001';

/**
 * A package by name, resolved from the folder of the file under test and imported by this
 * runtime: the very module instance that file gets when it imports the name.
 */
function packageLoader(root: string, subject: string): RowLoader['loadPackage'] {
	const from = dirname(resolve(root, subject));
	return async (name) => (await import(Bun.resolveSync(name, from))) as Exports;
}

/** Plain imports by this runtime: what the call lane has always done. */
function plainLoader(root: string, subject: string): RowLoader {
	const loaded = new Map<string, Promise<Exports>>();
	return {
		load(file) {
			const pending =
				loaded.get(file) ?? (import(pathToFileURL(resolve(root, file)).href) as Promise<Exports>);
			loaded.set(file, pending);
			return pending;
		},
		loadPackage: packageLoader(root, subject),
		faults: []
	};
}

/**
 * The package's own Vite server, as the server render lane uses it: `.svelte.ts` modules are
 * compiled by Svelte, and package aliases and SvelteKit's `$app/*` modules resolve. A row that
 * replaces modules gets a server of its own.
 */
async function viteLoader(root: string, job: CallJob): Promise<RowLoader> {
	const vite = job.vite!;
	const { serverFor } = await import('./ssrServers');
	const standIns = { functions: [], builds: [], modules: vite.modules };
	const request = { op: 'load' as const, pkgDir: vite.pkgDir, standIns, field: 'invoke.modules' };
	const { server, faults } = await serverFor(root, request);
	return {
		load: (file) => server.ssrLoadModule(resolve(root, file)),
		loadPackage: packageLoader(root, job.spec.file),
		faults
	};
}

/** Call before anything changes the working directory: row files are relative to it. */
export function openLoader(job: CallJob): Promise<RowLoader> {
	const root = process.cwd();
	if (job.vite) return viteLoader(root, job);
	return Promise.resolve(plainLoader(root, job.spec.file));
}
