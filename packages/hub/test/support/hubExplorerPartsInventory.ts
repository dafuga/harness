import type { PlanRecord } from '../../../desktop/src/models/planning-collaboration/PlanningPort.types';
import { buildExplorerParts } from '../../src/routes/api/[...path]/hub-projection-service/hub-explorer-parts/hubExplorerParts';
import type {
	ExplorerFactorySource,
	ExplorerInventory
} from '../../src/routes/api/[...path]/hub-projection-service/hub-explorer-parts/hubExplorerParts.types';
import { declared, item, manifest, scenario } from './hubExplorerPartsFixture';
import { commit, project } from './projectionFixture';

const pageUnit = manifest({
	id: 'hub.page.projects',
	kind: 'page',
	title: '/projects',
	composition: { level: 'page', uses: ['hub.component.card'] },
	owns: { source: ['packages/hub/src/routes/projects/+page.svelte'], symbols: ['+page'] },
	contract: declared([], [{ name: '+page', type: 'markup', description: 'Projects markup' }]),
	dependencies: [
		{ unit: 'hub.component.card', via: 'import', origin: 'derived' },
		{ unit: 'service.homefactory-load-value', via: 'contract', origin: 'derived' }
	],
	scenarios: ['hub-projects-states'],
	preview: { scenario: 'hub-projects-states', state: 'ready', viewport: 'desktop' }
});
const componentUnit = manifest({
	id: 'hub.component.card',
	kind: 'component',
	title: 'Card',
	contract: declared(
		[{ name: 'title', type: 'string', required: true, description: 'Card title' }],
		[]
	),
	scenarios: ['hub-projects-states'],
	preview: { scenario: 'hub-projects-states', state: 'ready', viewport: 'tablet' }
});
const serviceUnit = manifest({
	id: 'service.homefactory-load-value',
	kind: 'service',
	title: 'HomeFactory load-value'
});
const pageItem = item({
	id: 'hub.page.projects',
	title: '/projects',
	changed: true,
	hasPlan: true,
	latestVersion: 'v001',
	approvedVersion: 'v001'
});
const componentItem = item({
	id: 'hub.component.card',
	category: 'components',
	kind: 'component',
	title: 'Card'
});
const serviceItem = item({
	id: 'service.homefactory-load-value',
	category: 'services',
	kind: 'service',
	title: 'HomeFactory load-value'
});
const image = (viewport: string, sha: string) => ({
	state: 'ready',
	viewport,
	sha256: sha,
	bytes: 100
});
const record: PlanRecord = {
	id: 'hub.page.projects',
	path: 'src/pages/projects',
	category: 'pages',
	title: '/projects',
	goal: 'Projects page for the hub.',
	lifecycle: 'approved',
	contract: {
		inputs: [],
		outputs: [{ name: '+page', type: 'markup' }],
		errors: [],
		hash: 'a'.repeat(64)
	},
	versions: [
		{
			version: 'v001',
			createdAt: '2026-12-01T00:00:00Z',
			commit: null,
			generator: 'codex · fixture',
			prompt: 'SECRET PROMPT MUST NOT LEAK',
			notes: 'SECRET NOTES MUST NOT LEAK',
			baseRevision: 'b'.repeat(40),
			images: [
				image('desktop', 'c'.repeat(64)),
				image('tablet', 'd'.repeat(64)),
				image('mobile', 'e'.repeat(64))
			],
			approval: {
				id: '11111111-1111-4111-8111-111111111111',
				version: 'v001',
				imageHashes: [],
				contractHash: 'a'.repeat(64),
				approvedAt: '2026-12-02T00:00:00Z',
				current: true
			}
		}
	],
	threads: []
};
const factory: ExplorerFactorySource = {
	name: 'HomeFactory',
	summary: 'Home counts from authorized hub data.',
	approved: true,
	steps: [
		{
			id: 'load-value',
			summary: 'Derive value from hub data.',
			kind: 'code',
			inputs: ['hubHome'],
			outputs: ['value'],
			placement: 'server',
			mockMode: 'local-fake',
			apiRequest: 'GET /api/hub-home'
		}
	],
	interfaceInputs: [{ name: 'hubHome', type: 'object' }],
	interfaceOutputs: [{ name: 'value', type: 'string' }],
	interfaceErrors: ['MALFORMED_REQUEST'],
	lastRun: { status: 'passed', steps: [{ id: 'load-value', passed: true }] }
};
export const explorerInventory: ExplorerInventory = {
	units: [pageUnit, componentUnit, serviceUnit],
	items: [pageItem, componentItem, serviceItem],
	listed: [pageItem, componentItem],
	records: [record],
	scenarios: [
		scenario({
			id: 'hub-projects-states',
			units: ['hub.page.projects', 'hub.component.card'],
			tests: [
				{
					id: 'hub-projects-ready',
					kind: 'unit',
					runner: 'vitest',
					target: 'test/hub-projects.test.ts'
				}
			]
		}),
		scenario({
			id: 'home-factory-check',
			title: 'Home factory check',
			units: ['service.homefactory-load-value'],
			tests: [
				{
					id: 'home-load-value',
					kind: 'unit',
					runner: 'vitest',
					target: 'test/home-factory.test.ts'
				}
			]
		})
	],
	factories: [factory],
	parts: [
		{
			unitId: 'service.homefactory-load-value',
			status: 'built',
			owners: ['HomeFactory'],
			firstWriter: 'HomeFactory'
		},
		{
			unitId: 'hub.component.card',
			status: 'built',
			owners: ['HomeFactory'],
			firstWriter: 'HomeFactory'
		}
	]
};
export const explorerData = buildExplorerParts(explorerInventory, project.id, commit);
