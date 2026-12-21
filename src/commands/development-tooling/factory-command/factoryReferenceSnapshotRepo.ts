// @harness-uid u_kw7hf3onif
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { collectHostUse } from './factoryReferenceHosts';
import type { RepoSnapshotPayload } from './factoryReferenceSnapshot.types';

const SOURCE_FACTORY_DIRS = [
	'packages/hub/src/lib/factories',
	'packages/reports/src/lib/projects-sessions/hub-home',
	'packages/tracker-hub/src/lib/projects-sessions/protocol',
	'packages/tracker-hub/src/lib/projects-sessions/backup'
];
const PAGE_DIRS = [
	'packages/hub/src/built/pages',
	'packages/hub/src/components',
	'packages/reports/src/components/projects-sessions/hub-home'
];
const COMPONENT_DIRS = [
	'packages/hub/src/built/components',
	'packages/hub/src/components',
	'packages/reports/src/components/projects-sessions/hub-home'
];
const SERVER_SOURCE_DIRS = ['packages/hub/src', 'packages/reports/src', 'packages/tracker-hub/src'];
const NON_TEST_FILE_RE = /\.(ts|svelte)$/;
const TEST_FILE_RE = /(?:\.test\.|\.spec\.|\/test\/|\/tests\/|\.types\.ts$)/;
/** The public marketing site is not a Hub page; its HomePage must not count as Hub home. */
const NON_HUB_PAGE_RE = /\/public-site\//;

function isDir(path: string): boolean {
	return existsSync(path) && statSync(path).isDirectory();
}

function safeRead(path: string): string | undefined {
	try {
		return existsSync(path) && statSync(path).isFile() ? readFileSync(path, 'utf8') : undefined;
	} catch {
		return undefined;
	}
}

function walkFiles(dir: string, exts: RegExp, out: string[] = []): string[] {
	if (!isDir(dir)) return out;
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) walkFiles(full, exts, out);
		else if (exts.test(entry.name)) out.push(full);
	}
	return out;
}

function collectSourceFactoryNames(root: string): string[] {
	const names = new Set<string>();
	for (const rel of SOURCE_FACTORY_DIRS) {
		const dir = join(root, rel);
		if (!isDir(dir)) continue;
		for (const entry of readdirSync(dir)) {
			if (!entry.endsWith('.ts') || entry.endsWith('.types.ts')) continue;
			const base = basename(entry, '.ts');
			if (/Factory$/i.test(base)) names.add(base.charAt(0).toUpperCase() + base.slice(1));
			const text = safeRead(join(dir, entry)) ?? '';
			for (const m of text.matchAll(
				/export\s+(?:class|function|const)\s+([A-Z][A-Za-z0-9]*Factory)\b/g
			)) {
				names.add(m[1]);
			}
		}
	}
	return [...names].sort();
}

function collectSvelteFiles(root: string, dirs: string[], filter: RegExp, exclude?: RegExp) {
	const seen = new Set<string>();
	const out: Array<{ file: string; component: string; content: string }> = [];
	for (const dir of dirs) {
		for (const full of walkFiles(join(root, dir), filter)) {
			if (exclude?.test(full)) continue;
			const file = relative(root, full).replaceAll('\\', '/');
			if (seen.has(file)) continue;
			seen.add(file);
			const content = safeRead(full);
			if (content !== undefined) out.push({ file, component: basename(full, '.svelte'), content });
		}
	}
	return out;
}

function collectNonTestServerImports(root: string): Array<{ file: string; content: string }> {
	const out: Array<{ file: string; content: string }> = [];
	for (const relDir of SERVER_SOURCE_DIRS) {
		for (const full of walkFiles(join(root, relDir), NON_TEST_FILE_RE)) {
			const file = relative(root, full).replaceAll('\\', '/');
			if (TEST_FILE_RE.test(file)) continue;
			const content = safeRead(full);
			if (!content?.includes('ServerFactory')) continue;
			out.push({ file, content });
		}
	}
	return out;
}

/** Hub pages, each with its sibling `<Name>.ts` helper folded in (e.g. VaultPage.ts). */
function collectPageFiles(root: string) {
	return collectSvelteFiles(root, PAGE_DIRS, /Page\.svelte$/, NON_HUB_PAGE_RE).map((page) => {
		const helper = safeRead(join(root, page.file.replace(/\.svelte$/, '.ts')));
		return helper === undefined ? page : { ...page, content: `${page.content}\n${helper}` };
	});
}

/** Collects raw repository factory and wiring snapshot files from disk for FactoryReferenceCheckFactory. */
export function collectRepoSnapshot(root: string): RepoSnapshotPayload {
	const designDir = join(root, 'designs/factories');
	const factoryJsons = isDir(designDir)
		? readdirSync(designDir)
				.sort()
				.flatMap((name) => {
					const content = safeRead(join(designDir, name, 'factory.json'));
					return content === undefined ? [] : [{ name, content }];
				})
		: [];
	const builtDir = join(root, 'output/built-factories');
	const builtFactories = isDir(builtDir)
		? readdirSync(builtDir)
				.sort()
				.filter((name) => {
					const dir = join(builtDir, name);
					return (
						isDir(dir) && (existsSync(join(dir, 'steps')) || existsSync(join(dir, 'receipt.json')))
					);
				})
		: [];
	const adapterPaths = [
		'packages/hub/src/adapters',
		'packages/desktop/src',
		'src/adapters'
	].flatMap((pkg) =>
		walkFiles(join(root, pkg), /\.(ts|js)$/).map((f) => relative(root, f).replaceAll('\\', '/'))
	);
	return {
		factoryJsons,
		builtFactories,
		sourceFactories: collectSourceFactoryNames(root),
		dispatchText: safeRead(join(root, 'packages/hub/src/lib/factories/hubApiFactoryDispatch.ts')),
		trackerText: safeRead(join(root, 'packages/hub/src/lib/explorer/trackerFactoryConsumers.ts')),
		platformsJson: safeRead(join(root, 'harness.platforms.json')),
		adapterPaths,
		pageFiles: collectPageFiles(root),
		componentFiles: collectSvelteFiles(root, COMPONENT_DIRS, /\.svelte$/, /Page\.svelte$/),
		nonTestSources: collectNonTestServerImports(root),
		hostUse: collectHostUse(root)
	};
}
