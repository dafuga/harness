// @harness-uid u_kw7hf3onif
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import type {
	DesignSourcesSnapshot,
	RepoSnapshotPayload,
	SnapshotOptions
} from './factoryReferenceSnapshot.types';

export type { DesignSourcesSnapshot, RepoSnapshotPayload, SnapshotOptions };

const HUB_CONTRACTS_PATH = 'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';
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

function isSafeRel(path: string): boolean {
	return !path.startsWith('/') && !path.includes('..') && !path.includes('\\');
}

function readPrototypeEntry(
	root: string,
	rawPath: string
): { source: string; kind: 'html' | 'json'; content: string } | undefined {
	const full = resolve(root, rawPath);
	if (!existsSync(full)) return undefined;
	let target = full;
	if (isDir(full)) {
		const bundle = join(full, 'prototype.json');
		target = existsSync(bundle) ? bundle : join(full, 'index.html');
	}
	const content = safeRead(target);
	if (content === undefined) return undefined;
	return {
		source: relative(root, target).replaceAll('\\', '/'),
		kind: target.endsWith('.json') ? 'json' : 'html',
		content
	};
}

function findStoredSnapshot(dir: string): string | undefined {
	const planPath = join(dir, 'plan.json');
	const planText = safeRead(planPath);
	if (planText) {
		try {
			const parsed = JSON.parse(planText) as { snapshotPath?: unknown };
			if (typeof parsed.snapshotPath === 'string' && isSafeRel(parsed.snapshotPath.trim())) {
				const candidate = join(dir, parsed.snapshotPath.trim());
				if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
			}
		} catch {
			// Fall through to standard candidate filenames.
		}
	}
	for (const file of [
		'prototype-snapshot.json',
		'prototype-snapshot.html',
		'prototype.json',
		'index.html'
	]) {
		const candidate = join(dir, file);
		if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
	}
	return undefined;
}

function collectDesignFolder(root: string, folder: string) {
	const dir = join(root, folder);
	if (!isDir(dir)) return [];
	return readdirSync(dir)
		.sort()
		.filter((name) => name.endsWith('.json'))
		.flatMap((name) => {
			const full = join(dir, name);
			const content = safeRead(full);
			return content === undefined
				? []
				: [{ source: relative(root, full).replaceAll('\\', '/'), content }];
		});
}

function collectStoredSnapshots(root: string) {
	const out: Array<{ source: string; kind: 'html' | 'json'; content: string }> = [];
	for (const folder of ['output/build-plans/prototypes', 'output/prototypes']) {
		const base = join(root, folder);
		if (!isDir(base)) continue;
		for (const entry of readdirSync(base).sort()) {
			const dir = join(base, entry);
			if (!isDir(dir)) continue;
			const snap = findStoredSnapshot(dir);
			if (!snap) continue;
			const hit = readPrototypeEntry(root, relative(root, snap));
			if (hit) out.push(hit);
		}
	}
	return out;
}

/** Collects raw design/prototype snapshot files from disk for FactoryReferenceCheckFactory. */
export function collectDesignSourcesSnapshot(options: SnapshotOptions): DesignSourcesSnapshot {
	const { root } = options;
	const prototypeFiles: DesignSourcesSnapshot['prototypeFiles'] = [];
	for (const p of [options.prototypePath, options.manifestPath, ...(options.designPaths ?? [])]) {
		if (!p) continue;
		const hit = readPrototypeEntry(root, p);
		if (hit) prototypeFiles.push(hit);
	}
	const hasExplicit = Boolean(options.prototypePath ?? options.designPaths?.length);
	let hubContracts: DesignSourcesSnapshot['hubContracts'];
	if (!hasExplicit) {
		prototypeFiles.push(...collectStoredSnapshots(root));
		const text = safeRead(join(root, HUB_CONTRACTS_PATH));
		if (text !== undefined) hubContracts = { source: HUB_CONTRACTS_PATH, content: text };
	}
	const designSheets = [
		...collectDesignFolder(root, 'designs/pages'),
		...collectDesignFolder(root, 'designs/components')
	];
	return { prototypeFiles, ...(hubContracts ? { hubContracts } : {}), designSheets };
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
		pageFiles: collectSvelteFiles(root, PAGE_DIRS, /Page\.svelte$/),
		componentFiles: collectSvelteFiles(root, COMPONENT_DIRS, /\.svelte$/, /Page\.svelte$/)
	};
}
