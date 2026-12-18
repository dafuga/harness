import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import type {
	ExplorerFactoryGroup,
	ExplorerFactorySummary,
	ExplorerUiPartSummary,
	LiveProjectPartsSnapshot
} from './readLiveProjectParts.types';
import { parsePartContract, resolvePartScreenshots } from './readPartContractAndMedia';

const RETIRED_PAGE_FACTORY_RE = /^(?:HubPagesShellFactory|Hub[A-Z]\w*PageFactory)$/;
const BUILD_PIPELINE_NAMES = new Set([
	'BuildFactory',
	'DesignFactory',
	'FactoryBuildFactory',
	'FactoryPlanFactory',
	'PlanFactory',
	'TestFactory',
	'UIBuildFactory',
	'UIDesignFactory',
	'UIPlanFactory',
	'UiDesign'
]);

const FACTORY_CONSUMERS: Record<string, string[]> = {
	ExplorerFactory: ['HubProjectFactoriesPage', 'HubExplorePage'],
	TasksFactory: ['HubTasksDuetPage'],
	TaskDetailFactory: ['HubTasksDuetPage', 'TaskDetailPane'],
	ProjectsFactory: ['HubProjectsPage'],
	ProjectDetailFactory: ['HubProjectDetailPage', 'HubProjectFactoriesPage'],
	FeedbackFactory: ['FeedbackWidget'],
	HomeFactory: ['HubHomePage'],
	AgentsFactory: ['HubAgentsPage'],
	PlansFactory: ['HubPlansPage'],
	RemindersFactory: ['HubRemindersPage'],
	ScheduledFactory: ['HubScheduledPage'],
	SettingsFactory: ['HubSettingsPage'],
	VaultRequestsFactory: ['HubVaultPage'],
	AuthDevicesFactory: ['HubDevicesPage', 'HubSignInGate']
};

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

function collectUsedBy(files: string[]): Map<string, string[]> {
	const usedBy = new Map<string, Set<string>>();
	const importRe = /import\s+\w+\s+from\s+['"][^'"]*\/([A-Za-z]\w*)\.svelte['"]/g;
	for (const file of files) {
		const owner = basename(file, '.svelte');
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

function factoryConsumers(name: string, group: ExplorerFactoryGroup): string[] {
	return FACTORY_CONSUMERS[name] ?? (group === 'build-pipeline' ? ['Harness CLI'] : []);
}

function readOneFactory(root: string, dir: string, folder: string): ExplorerFactorySummary | null {
	if (RETIRED_PAGE_FACTORY_RE.test(folder)) return null;
	const specPath = join(dir, folder, 'factory.json');
	if (!existsSync(specPath)) return null;
	const spec = JSON.parse(readFileSync(specPath, 'utf8')) as {
		name?: string;
		summary?: string;
		steps?: unknown[];
	};
	const name = spec.name ?? folder;
	const builtStepsDir = join(root, 'output', 'built-factories', name, 'steps');
	const isComplete = existsSync(builtStepsDir) && readdirSync(builtStepsDir).length > 0;
	const group: ExplorerFactoryGroup = BUILD_PIPELINE_NAMES.has(name)
		? 'build-pipeline'
		: 'hub-operations';
	return {
		name,
		summary: spec.summary ?? '',
		group,
		status: isComplete ? 'Complete' : 'Design only',
		stepCount: Array.isArray(spec.steps) ? spec.steps.length : 0,
		usedBy: factoryConsumers(name, group)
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

function readUiParts(root: string): {
	pages: ExplorerUiPartSummary[];
	components: ExplorerUiPartSummary[];
} {
	const builtDir = join(root, 'packages', 'hub', 'src', 'built');
	const pageFiles = listSvelteFiles(join(builtDir, 'pages'));
	const compFiles = listSvelteFiles(join(builtDir, 'components'));
	const usedBy = collectUsedBy([...pageFiles, ...compFiles]);
	const toEntry = (file: string, kind: 'page' | 'component'): ExplorerUiPartSummary => {
		const name = basename(file, '.svelte');
		const rel = relative(root, file).replace(/\\/g, '/');
		const group = kind === 'page' ? 'pages' : (rel.split('/').at(-2) ?? 'shared');
		const contract = parsePartContract(readFileSync(file, 'utf8'));
		const screenshots = resolvePartScreenshots(root, name);
		return {
			name,
			kind,
			group,
			path: rel,
			status: 'Live',
			usedBy: usedBy.get(name) ?? [],
			contract,
			...(screenshots ? { screenshots } : {})
		};
	};
	return {
		pages: pageFiles.map((f) => toEntry(f, 'page')).sort((a, b) => a.name.localeCompare(b.name)),
		components: compFiles
			.map((f) => toEntry(f, 'component'))
			.sort((a, b) => a.name.localeCompare(b.name))
	};
}

/** Read live Harness project parts (pages, components, and active domain factories) from disk. */
export function readLiveProjectParts(
	startDir = process.cwd(),
	project = 'Harness'
): LiveProjectPartsSnapshot {
	const root = findRepoRoot(startDir);
	const factories = readFactories(root);
	const { pages, components } = readUiParts(root);
	return {
		project,
		source: 'live',
		counts: {
			pages: pages.length,
			components: components.length,
			factories: factories.length,
			completeFactories: factories.filter((f) => f.status === 'Complete').length
		},
		pages,
		components,
		factories
	};
}
