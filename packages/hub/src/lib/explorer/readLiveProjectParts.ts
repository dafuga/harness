import { withPageSpeed } from './readPageSpeedMeasures';
import type { ReadPageSpeedOptions } from './readPageSpeedMeasures.types';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { byName, catalogParts, designSources } from '../factories/ExplorerFactory.catalogParts';
import {
	extractFactoryContract,
	isWiredFactory,
	resolveFactoryConsumers
} from './readFactoryMetadata';
import type {
	ExplorerFactoryGroup,
	ExplorerFactorySummary,
	ExplorerUiPartSummary,
	FactorySpecJson,
	LiveProjectPartsSnapshot,
	WorkspaceGallery
} from './readLiveProjectParts.types';
import {
	parsePartContract,
	resolvePartScreenshots,
	workspaceCaptures
} from './readPartContractAndMedia';
import { buildProjectCatalogExtras } from './readProjectCatalogData';

const RETIRED_PAGE_FACTORY_RE = /^(?:HubPagesShellFactory|Hub[A-Z]\w*PageFactory)$/;
const BUILD_PIPELINE_NAMES = new Set([
	'BuildFactory',
	'DesignFactory',
	'FactoryBuildFactory',
	'FactoryPlanFactory',
	'FactoryReferenceCheckFactory',
	'LandFactory',
	'PlanFactory',
	'TestFactory',
	'UIBuildFactory',
	'UIDesignFactory',
	'UIPlanFactory',
	'UIRefineFactory',
	'UiDesign'
]);

function findRepoRoot(startDir: string): string {
	let dir = resolve(startDir);
	for (let i = 0; i < 6; i++) {
		if (existsSync(join(dir, 'designs', 'factories'))) return dir;
		const parent = resolve(dir, '..');
		if (parent === dir) break;
		dir = parent;
	}
	return resolve(startDir);
}

function listSvelteFiles(dir: string): string[] {
	if (!existsSync(dir)) return [];
	const out: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...listSvelteFiles(full));
		else if (entry.name.endsWith('.svelte')) out.push(full);
	}
	return out;
}

function consumerLabel(root: string, file: string): string {
	const rel = relative(root, file).replace(/\\/g, '/');
	const routeMatch = rel.match(/^packages\/hub\/src\/routes\/(.*)\/\+page\.svelte$/);
	if (routeMatch) return `/${routeMatch[1]}`;
	if (rel === 'packages/hub/src/routes/+page.svelte') return '/';
	if (rel === 'packages/hub/src/routes/+layout.svelte') return '+layout';
	return basename(file, '.svelte');
}

function collectUsedBy(root: string, files: string[]): Map<string, string[]> {
	const usedBy = new Map<string, Set<string>>();
	const importRe =
		/import\s+\w+(?:\s*,\s*\{[^}]*\})?\s+from\s+['"][^'"]*\/([A-Za-z]\w*)\.svelte['"]/g;
	for (const file of files) {
		const owner = consumerLabel(root, file);
		const text = readFileSync(file, 'utf8');
		for (const match of text.matchAll(importRe)) {
			const target = match[1];
			if (target === owner) continue;
			const set = usedBy.get(target) ?? new Set<string>();
			set.add(owner);
			usedBy.set(target, set);
		}
	}
	return new Map([...usedBy.entries()].map(([k, v]) => [k, [...v].sort()]));
}

function readOneFactory(root: string, dir: string, folder: string): ExplorerFactorySummary | null {
	if (RETIRED_PAGE_FACTORY_RE.test(folder)) return null;
	const specPath = join(dir, folder, 'factory.json');
	if (!existsSync(specPath)) return null;
	const spec = JSON.parse(readFileSync(specPath, 'utf8')) as FactorySpecJson;
	const name = spec.name ?? folder;
	const builtStepsDir = join(root, 'output', 'built-factories', name, 'steps');
	const isBuilt = existsSync(builtStepsDir) && readdirSync(builtStepsDir).length > 0;
	const isComplete = isBuilt || isWiredFactory(name);
	const group: ExplorerFactoryGroup = BUILD_PIPELINE_NAMES.has(name)
		? 'build-pipeline'
		: 'hub-operations';
	return {
		name,
		summary: spec.summary ?? '',
		group,
		status: isComplete ? 'Complete' : 'Design only',
		stepCount: Array.isArray(spec.steps) ? spec.steps.length : 0,
		usedBy: resolveFactoryConsumers(name, group),
		contract: extractFactoryContract(spec)
	};
}

function readFactories(root: string): ExplorerFactorySummary[] {
	const dir = join(root, 'designs', 'factories');
	if (!existsSync(dir)) return [];
	const items: ExplorerFactorySummary[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const parsed = readOneFactory(root, dir, entry.name);
		if (parsed) items.push(parsed);
	}
	return items.sort((a, b) => a.name.localeCompare(b.name));
}

function publishedCaptures(root: string, files: Record<string, string>) {
	return Object.entries(files).map(([viewport, path]) => {
		const file = basename(path);
		const state = '2026-12-18-built';
		const data = readFileSync(join(root, 'design-snapshots', state, file));
		const sha256 = createHash('sha256').update(data).digest('hex');
		return { viewport, path, state, bytes: data.length, sha256 };
	});
}

function uiPartEntry(
	ctx: {
		root: string;
		usedBy: Map<string, string[]>;
		gallery?: WorkspaceGallery;
		design?: boolean;
	},
	file: string,
	kind: 'page' | 'component'
): ExplorerUiPartSummary {
	const { root, usedBy, gallery } = ctx;
	const source = basename(file, '.svelte');
	const name = ctx.design && source === 'HubComputersPage' ? 'ComputersPage' : source;
	const rel = relative(root, file).replace(/\\/g, '/');
	const group = kind === 'page' ? 'pages' : (rel.split('/').at(-2) ?? 'shared');
	const contract = parsePartContract(readFileSync(file, 'utf8'));
	const screenshots = gallery ? undefined : resolvePartScreenshots(root, name);
	return {
		name,
		kind,
		group,
		path: rel,
		status: 'Live',
		usedBy: usedBy.get(source) ?? [],
		contract,
		...(screenshots ? { screenshots, captures: publishedCaptures(root, { ...screenshots }) } : {})
	};
}

function readUiParts(root: string, specs: ExplorerFactorySummary[], gallery?: WorkspaceGallery) {
	const hubSrcDir = join(root, 'packages', 'hub', 'src'),
		builtDir = join(hubSrcDir, 'built');
	const design = designSources(root, listSvelteFiles);
	const builtPages = listSvelteFiles(join(builtDir, 'pages'));
	const pageFiles = design?.pages ?? builtPages;
	const compFiles = listSvelteFiles(join(builtDir, 'components'));
	const wrapperFiles = listSvelteFiles(join(hubSrcDir, 'components'));
	const shared = design?.shared ?? [];
	const all = [
		...pageFiles,
		...(design ? [...builtPages, ...design.desktop] : []),
		...shared,
		...compFiles,
		...listSvelteFiles(join(hubSrcDir, 'routes')),
		...wrapperFiles
	];
	const ctx = { root, usedBy: collectUsedBy(root, all), gallery, design: !!design };
	const pairs = gallery ? workspaceCaptures(gallery) : undefined;
	const entries = (files: string[], kind: 'page' | 'component') =>
		files.map((file) => uiPartEntry(ctx, file, kind));
	const pages = entries(pageFiles, 'page').map((page, i) => ({ ...page, ...pairs?.[i] }));
	const components = entries(
		design ? [...shared, ...wrapperFiles, ...compFiles] : compFiles,
		'component'
	);
	if (!design) return { pages, components, factories: specs, usedBy: ctx.usedBy };
	const old = [...entries(builtPages, 'page'), ...entries(compFiles, 'component')];
	return {
		...catalogParts(root, { pages, components, old }, specs, ctx.usedBy, !!gallery),
		usedBy: ctx.usedBy
	};
}

/** Read live Harness project parts (pages, components, and active domain factories) from disk. */
export function readLiveProjectParts(
	startDir = process.cwd(),
	project = 'Harness',
	gallery?: WorkspaceGallery,
	speed?: ReadPageSpeedOptions
): LiveProjectPartsSnapshot {
	const root = findRepoRoot(startDir);
	const raw = readUiParts(root, readFactories(root), gallery);
	const { pages, components, factories } = byName(raw);
	const extras = buildProjectCatalogExtras(root, raw.usedBy, { pages, components, factories });
	return {
		project,
		source: 'live',
		counts: {
			pages: pages.length,
			components: extras.components.length,
			factories: extras.factories.length,
			completeFactories: extras.factories.filter((f) => f.status === 'Complete').length
		},
		pages: project === 'Harness' ? withPageSpeed(root, pages, speed) : pages,
		components: extras.components,
		factories: extras.factories,
		summary: extras.summary,
		modules: extras.modules,
		code: extras.code
	};
}
