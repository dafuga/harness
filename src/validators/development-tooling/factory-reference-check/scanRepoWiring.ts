// @harness-uid u_srmhlkz2lx
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import type {
	ComponentFactoryImport,
	FactoryCallSite,
	PageWiringInfo,
	RepoWiringState
} from '../FactoryReferenceCheckValidator.types';
import { isRecord, KNOWN_PLATFORM_IDS, normalizePageKey } from './parseMarkers';
import { scanRepoFactories } from './scanRepoFactories';

const VALUE_FACTORY_IMPORT_RE =
	/import\s+(?!type\b)([\s\S]*?)\s+from\s+['"]([^'"]*[Ff]actory[^'"]*)['"]/g;
const DATA_PART_RE = /\bdata-part=["']([^"']+)["']/gi;
const CALL_OBJECT_RE = /\b([A-Z][A-Za-z0-9]*Factory)\s*\(\s*\{([\s\S]{0,400}?)\}/g;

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

function walkFiles(dir: string, exts: RegExp, out: string[] = []): string[] {
	if (!existsSync(dir) || !statSync(dir).isDirectory()) return out;
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) walkFiles(full, exts, out);
		else if (exts.test(entry.name)) out.push(full);
	}
	return out;
}

function factoryFromSpecifier(specifier: string): string | undefined {
	if (/\.types(?:\.ts)?$/.test(specifier)) return undefined;
	const base =
		specifier
			.split('/')
			.pop()
			?.replace(/\.[a-z]+$/, '') ?? '';
	const stem = base.split('.')[0] ?? '';
	if (!/Factory$/i.test(stem)) return undefined;
	return stem.charAt(0).toUpperCase() + stem.slice(1);
}

function extractImportedFactories(source: string): string[] {
	const found = new Set<string>();
	for (const match of source.matchAll(VALUE_FACTORY_IMPORT_RE)) {
		const clause = match[1].trim();
		if (/^\{[\s\S]*\}$/.test(clause)) {
			const specifiers = clause
				.slice(1, -1)
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean);
			if (specifiers.every((s) => s.startsWith('type '))) continue;
		}
		const name = factoryFromSpecifier(match[2]);
		if (name) found.add(name);
	}
	return [...found].sort();
}

function extractCallSites(file: string, source: string): FactoryCallSite[] {
	const sites: FactoryCallSite[] = [];
	for (const match of source.matchAll(CALL_OBJECT_RE)) {
		const body = match[2];
		const keys = [...body.matchAll(/(?:^|,)\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?::|,|$)/g)].map(
			(k) => k[1]
		);
		if (keys.length) sites.push({ file, factory: match[1], passedKeys: [...new Set(keys)] });
	}
	return sites;
}

function readConfiguredPlatforms(root: string): {
	platformIds: Set<string>;
	configuredPlatforms: Set<string>;
	platformStatuses: Map<string, string>;
} {
	const platformIds = new Set<string>();
	const configuredPlatforms = new Set<string>();
	const platformStatuses = new Map<string, string>();
	const path = join(root, 'harness.platforms.json');
	if (!existsSync(path)) return { platformIds, configuredPlatforms, platformStatuses };
	try {
		const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
		const list = isRecord(raw) && Array.isArray(raw.platforms) ? raw.platforms : [];
		for (const item of list) {
			if (!isRecord(item) || typeof item.id !== 'string') continue;
			const id = item.id.toLowerCase();
			const status = typeof item.status === 'string' ? item.status : 'unknown';
			platformIds.add(id);
			platformStatuses.set(id, status);
			if (status !== 'not-configured') configuredPlatforms.add(id);
		}
	} catch {
		return { platformIds, configuredPlatforms, platformStatuses };
	}
	return { platformIds, configuredPlatforms, platformStatuses };
}

function scanPlatformAdapters(root: string): Map<string, string[]> {
	const adapters = new Map<string, string[]>();
	for (const pkg of ['packages/hub/src/adapters', 'packages/desktop/src', 'src/adapters']) {
		for (const file of walkFiles(join(root, pkg), /\.(ts|js)$/)) {
			const rel = relative(root, file).replaceAll('\\', '/').toLowerCase();
			for (const id of KNOWN_PLATFORM_IDS) {
				const webHub = id === 'web' && rel.includes('hub/src/adapters');
				if (rel.includes(`/${id}/`) || rel.includes(`-${id}`) || webHub) {
					adapters.set(id, [...(adapters.get(id) ?? []), rel]);
				}
			}
		}
	}
	return adapters;
}

function scanPlatforms(root: string) {
	return { ...readConfiguredPlatforms(root), platformAdapters: scanPlatformAdapters(root) };
}

function scanPages(root: string): PageWiringInfo[] {
	const pages: PageWiringInfo[] = [];
	const seen = new Set<string>();
	for (const dir of PAGE_DIRS) {
		for (const file of walkFiles(join(root, dir), /Page\.svelte$/)) {
			const rel = relative(root, file).replaceAll('\\', '/');
			if (seen.has(rel)) continue;
			seen.add(rel);
			const text = readFileSync(file, 'utf8');
			const dataParts = [...new Set([...text.matchAll(DATA_PART_RE)].map((m) => m[1].trim()))];
			pages.push({
				page: normalizePageKey(basename(file, '.svelte')),
				file: rel,
				imports: extractImportedFactories(text),
				calls: extractCallSites(rel, text),
				dataParts
			});
		}
	}
	return pages;
}

function scanComponents(root: string): ComponentFactoryImport[] {
	const found: ComponentFactoryImport[] = [];
	const seen = new Set<string>();
	for (const dir of COMPONENT_DIRS) {
		for (const file of walkFiles(join(root, dir), /\.svelte$/)) {
			if (/Page\.svelte$/.test(file)) continue;
			const rel = relative(root, file).replaceAll('\\', '/');
			if (seen.has(rel)) continue;
			seen.add(rel);
			const factories = extractImportedFactories(readFileSync(file, 'utf8'));
			if (factories.length) {
				found.push({ file: rel, component: basename(file, '.svelte'), factories });
			}
		}
	}
	return found;
}

/** Scans repository factories, Worker dispatch bindings, platform adapters, and page/component imports. */
export function scanRepoWiring(root: string): RepoWiringState {
	const factoryState = scanRepoFactories(root);
	const platforms = scanPlatforms(root);
	return {
		...factoryState,
		pages: scanPages(root),
		componentImports: scanComponents(root),
		...platforms
	};
}
