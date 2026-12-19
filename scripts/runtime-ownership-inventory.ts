import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
	OwnerKind,
	RuntimeCategory,
	RuntimeEntry,
	RuntimeOwnershipReport,
	RuntimeOwnershipSummary,
	RuntimeOwnershipViolations
} from './runtime-ownership-inventory.types';

interface ScanTarget {
	dir: string;
	category: RuntimeCategory;
	extensions: readonly string[];
}

interface UnitRecord {
	id: string;
	kind: string;
}

const SCAN_TARGETS: readonly ScanTarget[] = [
	{ dir: 'packages/hub/src/routes', category: 'route', extensions: ['.svelte', '.ts'] },
	{ dir: 'packages/desktop/src/routes', category: 'route', extensions: ['.svelte', '.ts'] },
	{ dir: 'packages/reports/src/routes', category: 'route', extensions: ['.svelte', '.ts'] },
	{ dir: 'packages/hub/src/services', category: 'service', extensions: ['.ts'] },
	{ dir: 'packages/desktop/src/services', category: 'service', extensions: ['.ts'] },
	{ dir: 'packages/reports/src/services', category: 'service', extensions: ['.ts'] },
	{ dir: 'src/services', category: 'service', extensions: ['.ts'] },
	{ dir: 'packages/hub/src/workers', category: 'worker', extensions: ['.ts'] },
	{ dir: 'packages/hub/src/components', category: 'component', extensions: ['.svelte'] },
	{ dir: 'packages/hub/src/built/components', category: 'component', extensions: ['.svelte'] },
	{ dir: 'packages/desktop/src/components', category: 'component', extensions: ['.svelte'] },
	{ dir: 'packages/reports/src/components', category: 'component', extensions: ['.svelte'] },
	{ dir: 'packages/desktop/src/main', category: 'native-bridge', extensions: ['.ts'] },
	{ dir: 'packages/desktop/src/preload', category: 'native-bridge', extensions: ['.ts'] },
	{ dir: 'packages/desktop/ios/App/App', category: 'native-bridge', extensions: ['.swift'] },
	{ dir: 'src/commands', category: 'cli-command', extensions: ['.ts'] },
	{ dir: 'src/cli', category: 'cli-command', extensions: ['.ts'] },
	{ dir: 'designs/factories', category: 'factory', extensions: ['factory.json'] }
];

const IGNORED_DIRS = new Set(['node_modules', '.svelte-kit', 'dist', 'build', '.git']);
const THIN_SHELL_PATTERN =
	/(?:^|\/)(?:\+layout(?:\.server)?\.(?:svelte|ts)|\+error\.svelte|hooks\.(?:server|client)\.ts|AppDelegate\.swift|SceneDelegate\.swift|preload\/index\.ts|main\/index\.ts)$/;
const DIRECT_SERVICE_IMPORT =
	/\b(?:import|export)\b[^;\n]*\bfrom\s+['"][^'"]*\/services\/[^'"]+['"]/;

function isIgnoredFile(relativePath: string): boolean {
	return /\.(?:test|spec|types|d)\.ts$|\.stories\./.test(relativePath);
}

function matchesExtension(name: string, extensions: readonly string[]): boolean {
	return extensions.some((ext) => name.endsWith(ext));
}

function walkFiles(root: string, relativeDir: string, extensions: readonly string[]): string[] {
	const fullDir = join(root, relativeDir);
	if (!existsSync(fullDir)) return [];
	const out: string[] = [];
	for (const entry of readdirSync(fullDir, { withFileTypes: true })) {
		if (IGNORED_DIRS.has(entry.name)) continue;
		const rel = `${relativeDir}/${entry.name}`;
		if (entry.isDirectory()) {
			out.push(...walkFiles(root, rel, extensions));
		} else if (entry.isFile() && matchesExtension(entry.name, extensions) && !isIgnoredFile(rel)) {
			out.push(rel);
		}
	}
	return out.sort();
}

function loadRegisteredUnits(root: string): Map<string, UnitRecord[]> {
	const map = new Map<string, UnitRecord[]>();
	const unitsDir = join(root, 'specification/units');
	if (!existsSync(unitsDir)) return map;
	for (const entry of readdirSync(unitsDir, { withFileTypes: true })) {
		if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
		indexUnitFile(join(unitsDir, entry.name), map);
	}
	return map;
}

function indexUnitFile(filePath: string, map: Map<string, UnitRecord[]>): void {
	const raw = JSON.parse(readFileSync(filePath, 'utf8')) as {
		id?: string;
		kind?: string;
		status?: string;
		owns?: { source?: string[] };
	};
	if (raw.status === 'retired' || !raw.id || !raw.owns?.source) return;
	const record: UnitRecord = { id: raw.id, kind: raw.kind ?? 'module' };
	for (const src of raw.owns.source) {
		const list = map.get(src) ?? [];
		list.push(record);
		map.set(src, list);
	}
}

function classifyOwner(
	path: string,
	category: RuntimeCategory,
	unitsByPath: Map<string, UnitRecord[]>
): { ownerKind: OwnerKind; owners: string[] } {
	if (category === 'factory') return { ownerKind: 'factory', owners: [path] };
	const units = unitsByPath.get(path) ?? [];
	if (units.length > 0) {
		const hasComponent = units.some((unit) => unit.kind === 'component' || unit.kind === 'page');
		return {
			ownerKind: hasComponent ? 'catalog-ui' : 'registered-unit',
			owners: units.map((unit) => unit.id).sort()
		};
	}
	if (THIN_SHELL_PATTERN.test(path)) return { ownerKind: 'thin-shell', owners: ['thin-shell'] };
	return { ownerKind: 'unowned', owners: [] };
}

function findDuplicateFactories(root: string, factoryPaths: readonly string[]): string[] {
	const byName = new Map<string, string[]>();
	for (const rel of factoryPaths) {
		const raw = JSON.parse(readFileSync(join(root, rel), 'utf8')) as { name?: string };
		const key = (raw.name ?? rel).trim().toLowerCase();
		const list = byName.get(key) ?? [];
		list.push(rel);
		byName.set(key, list);
	}
	const duplicates: string[] = [];
	for (const [name, paths] of byName) {
		if (paths.length > 1) duplicates.push(`${name}: ${paths.sort().join(', ')}`);
	}
	return duplicates.sort();
}

function hasDirectServiceCall(root: string, entry: RuntimeEntry): boolean {
	if (entry.category !== 'route' && entry.category !== 'component') return false;
	const source = readFileSync(join(root, entry.path), 'utf8');
	return DIRECT_SERVICE_IMPORT.test(source);
}

function isLegacyRoute(entry: RuntimeEntry): boolean {
	if (entry.category !== 'route') return false;
	return entry.ownerKind === 'unowned' || /(?:^|\/)(?:legacy|old-[^/]+)\//.test(entry.path);
}

function buildSummary(
	entries: readonly RuntimeEntry[],
	violations: RuntimeOwnershipViolations
): RuntimeOwnershipSummary {
	const byCategory: Record<RuntimeCategory, number> = {
		route: 0,
		service: 0,
		component: 0,
		worker: 0,
		'native-bridge': 0,
		'cli-command': 0,
		factory: 0
	};
	const byOwnerKind: Record<OwnerKind, number> = {
		'thin-shell': 0,
		factory: 0,
		'catalog-ui': 0,
		'registered-unit': 0,
		unowned: 0
	};
	for (const entry of entries) {
		byCategory[entry.category] += 1;
		byOwnerKind[entry.ownerKind] += 1;
	}
	return {
		totalEntries: entries.length,
		byCategory,
		byOwnerKind,
		totalViolations: countViolations(violations)
	};
}

export function countViolations(violations: RuntimeOwnershipViolations): number {
	return (
		violations.legacyRoutes.length +
		violations.directServiceCalls.length +
		violations.uncataloguedComponents.length +
		violations.duplicateFactories.length +
		violations.unownedFiles.length
	);
}

export function inventoryRuntimeOwnership(root: string): RuntimeOwnershipReport {
	const unitsByPath = loadRegisteredUnits(root);
	const entries: RuntimeEntry[] = [];
	const factoryPaths: string[] = [];
	for (const target of SCAN_TARGETS) {
		for (const rel of walkFiles(root, target.dir, target.extensions)) {
			if (target.category === 'factory') factoryPaths.push(rel);
			const { ownerKind, owners } = classifyOwner(rel, target.category, unitsByPath);
			entries.push({ path: rel, category: target.category, ownerKind, owners });
		}
	}
	const violations: RuntimeOwnershipViolations = {
		legacyRoutes: entries
			.filter(isLegacyRoute)
			.map((e) => e.path)
			.sort(),
		directServiceCalls: entries
			.filter((e) => hasDirectServiceCall(root, e))
			.map((e) => e.path)
			.sort(),
		uncataloguedComponents: entries
			.filter((e) => e.category === 'component' && e.ownerKind === 'unowned')
			.map((e) => e.path)
			.sort(),
		duplicateFactories: findDuplicateFactories(root, factoryPaths),
		unownedFiles: entries
			.filter((e) => e.ownerKind === 'unowned')
			.map((e) => e.path)
			.sort()
	};
	return { entries, violations, summary: buildSummary(entries, violations) };
}
