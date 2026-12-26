import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ExplorerFactorySummary, ExplorerUiPartSummary } from './readLiveProjectParts.types';
import type {
	ExplorerCodeItemSummary,
	ExplorerCodeKind,
	ExplorerModulesCatalog,
	ExplorerProjectSummary
} from './readProjectCatalogData.types';
import { readDesignSteps, readSharedModules } from './readProjectModulesData';

const LAYOUT_SHELLS = new Set(['AppShell', '+layout']);
const WORKSPACE_BARRIERS = new Set(['HubHome', 'HubRootPage', 'HubPersonalWorkspace']);
const PAGE_ALIASES: Record<string, string> = {
	'/': 'HomePage',
	HubHomePage: 'HomePage',
	HubProjectsPage: 'ProjectsPage',
	HubComputersPage: 'ComputersPage',
	HubRemindersPage: 'SchedulesPage',
	HubTasksDuetPage: 'TasksPage',
	HubAgentsPage: 'AgentsPage',
	HubBuiltTasksDuet: 'TasksPage',
	HubBuiltReminders: 'SchedulesPage',
	HubBuiltSettings: 'SettingsPage',
	HubPlansCollection: 'PlansPage',
	HubPersonalAgentsView: 'AgentsPage'
};

const UNIT_KIND_MAP: Partial<Record<string, ExplorerCodeKind>> = {
	type: 'Types',
	function: 'Functions',
	helper: 'Functions',
	endpoint: 'APIs',
	config: 'Configs',
	service: 'Services',
	model: 'Models',
	style: 'Styles',
	layout: 'Layouts',
	shell: 'Shells'
};

function expandPageNode(
	node: string,
	usedBy: ReadonlyMap<string, readonly string[]>,
	pageSet: ReadonlySet<string>,
	pages: Set<string>
): readonly string[] {
	if (LAYOUT_SHELLS.has(node)) {
		pageSet.forEach((p) => pages.add(p));
		return [];
	}
	const mapped = PAGE_ALIASES[node] ?? node;
	if (pageSet.has(mapped)) {
		pages.add(mapped);
		return [];
	}
	return WORKSPACE_BARRIERS.has(node) ? [] : (usedBy.get(node) ?? []);
}

function resolvePageConsumers(
	startName: string,
	usedBy: ReadonlyMap<string, readonly string[]>,
	pageSet: ReadonlySet<string>,
	extraDirect: readonly string[] = []
): string[] {
	if (LAYOUT_SHELLS.has(startName)) return [...pageSet].sort();
	const pages = new Set<string>();
	const seen = new Set<string>([startName]);
	const queue = [...(usedBy.get(startName) ?? []), ...extraDirect];
	while (queue.length > 0) {
		const next = queue.shift()!;
		if (seen.has(next)) continue;
		seen.add(next);
		queue.push(...expandPageNode(next, usedBy, pageSet, pages));
	}
	return [...pages].sort();
}

function parseCodeUnit(filePath: string): ExplorerCodeItemSummary | null {
	const unit = JSON.parse(readFileSync(filePath, 'utf8')) as {
		id?: string;
		title?: string;
		kind?: string;
		summary?: string;
	};
	const kind = unit.kind ? UNIT_KIND_MAP[unit.kind] : undefined;
	if (!kind || !unit.id) return null;
	return {
		id: unit.id,
		title: unit.title?.trim() || unit.id,
		kind,
		summary: unit.summary?.trim() || ''
	};
}

function readCodeCatalog(root: string): ExplorerCodeItemSummary[] {
	const dir = join(root, 'specification', 'units');
	if (!existsSync(dir)) return [];
	const items: ExplorerCodeItemSummary[] = [];
	for (const file of readdirSync(dir)) {
		if (!file.endsWith('.json')) continue;
		const parsed = parseCodeUnit(join(dir, file));
		if (parsed) items.push(parsed);
	}
	return items.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

/** Enrich live project parts with transitive page consumers, modules, code units, and summary counts. */
export function buildProjectCatalogExtras(
	root: string,
	usedBy: ReadonlyMap<string, readonly string[]>,
	parts: {
		pages: ExplorerUiPartSummary[];
		components: ExplorerUiPartSummary[];
		factories: ExplorerFactorySummary[];
	}
): {
	components: ExplorerUiPartSummary[];
	factories: ExplorerFactorySummary[];
	summary: ExplorerProjectSummary;
	modules: ExplorerModulesCatalog;
	code: ExplorerCodeItemSummary[];
} {
	const pageSet = new Set(parts.pages.map((p) => p.name));
	const components = parts.components.map((comp) => ({
		...comp,
		pageConsumers: resolvePageConsumers(comp.name, usedBy, pageSet, comp.usedBy)
	}));
	const factories = parts.factories.map((fac) => ({
		...fac,
		pageConsumers: resolvePageConsumers(fac.name, usedBy, pageSet, fac.usedBy)
	}));
	const shared = readSharedModules(root);
	const { steps: designSteps, totalSteps } = readDesignSteps(root);
	const usedOnMultiplePages = components.filter((c) => (c.pageConsumers?.length ?? 0) >= 2).length;
	return {
		components,
		factories,
		summary: {
			totalModules: null,
			components: components.length,
			usedOnMultiplePages,
			sharedModules: shared.length,
			stepsUsingShared: null,
			ownSteps: null,
			designSteps: totalSteps > 0 ? totalSteps : null
		},
		modules: { shared, designSteps },
		code: readCodeCatalog(root)
	};
}
