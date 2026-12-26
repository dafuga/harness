import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
	PageViewport,
	PageViewportShot
} from '../../src/services/agents-providers/PageDecisionsGateService.types';
import type { HubPageSpikeCase } from './hubPageFixtures.types';

const PROTOTYPE_ROOT = join('output', 'build-plans', 'prototypes', 'harness-hub-final');
const CONTRACTS_PATH = join(
	'packages',
	'reports',
	'src',
	'lib',
	'projects-sessions',
	'hub-home',
	'hubContracts.json'
);
const VIEWPORTS: readonly PageViewport[] = ['desktop', 'tablet', 'phone'];
const BLANK_PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

interface HubPageSpec {
	route: string;
	pageName: string;
	folder: string;
}

interface HubContractsDoc {
	pages: Record<
		string,
		{
			layout: string;
			name: string;
			own: { c: string[]; a: string[]; s: string[] };
			all: { c: string[] };
		}
	>;
}

const HUB_SPIKE_PAGES: readonly HubPageSpec[] = [
	{ route: 'home', pageName: 'HomePage', folder: 'home-settings' },
	{ route: 'tasks', pageName: 'TasksPage', folder: 'tasks' },
	{ route: 'projects', pageName: 'ProjectsPage', folder: 'projects' },
	{ route: 'agents', pageName: 'AgentsPage', folder: 'agents' },
	{ route: 'vault', pageName: 'VaultPage', folder: 'vault' }
];

function readCropBase64(root: string, spec: HubPageSpec, state: string, vp: PageViewport): string {
	const file = join(
		root,
		PROTOTYPE_ROOT,
		spec.folder,
		'reference-crops',
		`page-${spec.pageName}-${state}-${vp}.png`
	);
	return readFileSync(file).toString('base64');
}

function summarizePageContract(doc: HubContractsDoc, route: string): string {
	const page = doc.pages[route];
	if (!page) throw new Error(`Missing Hub page contract for route "${route}".`);
	return [
		`Name: ${page.name}; Layout: ${page.layout}`,
		`Own components: ${page.own.c.join(', ')}`,
		`Shared shell components: ${page.all.c.join(', ')}`,
		`Actions/factories: ${page.own.a.join(', ')}`
	].join('\n');
}

function loadDefaultShots(root: string, spec: HubPageSpec): PageViewportShot[] {
	return VIEWPORTS.map((viewport) => {
		const proto = readCropBase64(root, spec, 'default', viewport);
		return { viewport, prototypePngBase64: proto, builtPngBase64: proto };
	});
}

function buildKnownGoodCases(root: string, doc: HubContractsDoc): HubPageSpikeCase[] {
	return HUB_SPIKE_PAGES.map((spec) => ({
		id: `good-${spec.route}`,
		label: 'known-good',
		expectedPass: true,
		defectDescription:
			'Built screenshots match approved desktop/tablet/phone prototype crops and contract.',
		input: {
			pageId: `page.${spec.route}`,
			pageName: spec.pageName,
			route: `/${spec.route}`,
			state: 'default',
			contractSummary: summarizePageContract(doc, spec.route),
			viewports: loadDefaultShots(root, spec)
		}
	}));
}

function buildKnownBadCases(root: string, doc: HubContractsDoc): HubPageSpikeCase[] {
	const [home, tasks, projects, agents, vault] = HUB_SPIKE_PAGES;
	return [
		{
			id: 'bad-home-wrong-state',
			label: 'known-bad',
			expectedPass: false,
			defectDescription:
				'HomePage renders unavailable error state instead of default populated view.',
			input: {
				pageId: 'page.home',
				pageName: home.pageName,
				route: '/home',
				state: 'default',
				contractSummary: summarizePageContract(doc, home.route),
				viewports: VIEWPORTS.map((vp) => ({
					viewport: vp,
					prototypePngBase64: readCropBase64(root, home, 'default', vp),
					builtPngBase64: readCropBase64(root, home, 'unavailable', vp)
				}))
			}
		},
		{
			id: 'bad-tasks-wrong-page',
			label: 'known-bad',
			expectedPass: false,
			defectDescription: 'TasksPage renders VaultPage screenshots instead of TasksPage.',
			input: {
				pageId: 'page.tasks',
				pageName: tasks.pageName,
				route: '/tasks',
				state: 'default',
				contractSummary: summarizePageContract(doc, tasks.route),
				viewports: VIEWPORTS.map((vp) => ({
					viewport: vp,
					prototypePngBase64: readCropBase64(root, tasks, 'default', vp),
					builtPngBase64: readCropBase64(root, vault, 'default', vp)
				}))
			}
		},
		{
			id: 'bad-projects-swapped-viewport',
			label: 'known-bad',
			expectedPass: false,
			defectDescription: 'ProjectsPage renders phone layout inside the desktop viewport slot.',
			input: {
				pageId: 'page.projects',
				pageName: projects.pageName,
				route: '/projects',
				state: 'default',
				contractSummary: summarizePageContract(doc, projects.route),
				viewports: VIEWPORTS.map((vp) => ({
					viewport: vp,
					prototypePngBase64: readCropBase64(root, projects, 'default', vp),
					builtPngBase64: readCropBase64(root, projects, 'default', vp === 'desktop' ? 'phone' : vp)
				}))
			}
		},
		{
			id: 'bad-agents-empty-state',
			label: 'known-bad',
			expectedPass: false,
			defectDescription: 'AgentsPage renders empty state instead of default populated agents list.',
			input: {
				pageId: 'page.agents',
				pageName: agents.pageName,
				route: '/agents',
				state: 'default',
				contractSummary: summarizePageContract(doc, agents.route),
				viewports: VIEWPORTS.map((vp) => ({
					viewport: vp,
					prototypePngBase64: readCropBase64(root, agents, 'default', vp),
					builtPngBase64: readCropBase64(root, agents, 'empty', vp)
				}))
			}
		},
		{
			id: 'bad-vault-blank-render',
			label: 'known-bad',
			expectedPass: false,
			defectDescription: 'VaultPage renders a blank 1x1 PNG across all viewports.',
			input: {
				pageId: 'page.vault',
				pageName: vault.pageName,
				route: '/vault',
				state: 'default',
				contractSummary: summarizePageContract(doc, vault.route),
				viewports: VIEWPORTS.map((vp) => ({
					viewport: vp,
					prototypePngBase64: readCropBase64(root, vault, 'default', vp),
					builtPngBase64: BLANK_PNG_BASE64
				}))
			}
		}
	];
}

export function loadHubPageSpikeCases(root: string): HubPageSpikeCase[] {
	const doc = JSON.parse(readFileSync(join(root, CONTRACTS_PATH), 'utf8')) as HubContractsDoc;
	return [...buildKnownGoodCases(root, doc), ...buildKnownBadCases(root, doc)];
}
