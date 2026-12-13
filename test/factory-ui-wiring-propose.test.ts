import { test, expect } from 'vitest';
import { join, dirname } from 'node:path';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { withTempRepo } from './support/temporary';
import { discoverCatalog } from '../src/commands/development-tooling/factory-command/uiWiringDiscovery';
import { proposeUiWiring } from '../src/commands/development-tooling/factory-command/uiWiringPropose';
import { planUi, uiStates } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import {
	wiringSheet,
	wiringText
} from '../src/commands/development-tooling/factory-command/uiWiringSheet';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import inputs from '../output/built-factories/UIPlanFactory/plan-ui-mock.inputs.json';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';

function write(root: string, file: string, content: string) {
	const full = join(root, file);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}

function writeFactory(
	root: string,
	name: string,
	step: { id: string; inputs: string[]; outputs: string[] },
	fnName: string
) {
	write(root, `designs/factories/${name}/factory.json`, JSON.stringify({ name, steps: [step] }));
	write(
		root,
		`output/built-factories/${name}/steps/${step.id}/${step.id}.ts`,
		`export async function ${fnName}(){return {}}`
	);
}

async function assertSheetLayout(sheetPath: string) {
	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		for (const width of [1440, 390]) {
			const page = await browser.newPage({ viewport: { width, height: 900 } });
			await page.goto(pathToFileURL(sheetPath).href);
			const reviewText = await page.locator('[data-wiring-review]').innerText();
			expect(reviewText).toContain('Kind: component');
			expect(reviewText).toContain('Missing factories: 1');
			const panelText = await page.locator('[data-wiring-panel]').innerText();
			expect(panelText).toContain('src/components/NudgeCard.svelte');
			expect(panelText).toContain('NudgeFactory.snooze-nudge');
			expect(panelText).toContain('Missing factory');
			expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(
				width
			);
			await page.close();
		}
	} finally {
		await browser.close();
	}
}

test('discovers design factories, built-factories, app factory registries and API endpoints for any app', () =>
	withTempRepo(({ root }) => {
		writeFactory(
			root,
			'NudgeReminderFactory',
			{ id: 'send-nudge', inputs: ['reminderId'], outputs: ['deliveryStatus'] },
			'executeSendNudge'
		);
		write(
			root,
			'output/built-factories/FluoraPlantFactory/steps/water-plant/water-plant.ts',
			'export async function executeWaterPlant(){return {moisture:90}}'
		);
		write(
			root,
			'factory-registry.json',
			JSON.stringify({
				factories: [
					{
						name: 'FluoraPlantFactory',
						steps: [{ id: 'water-plant', inputs: ['plantId'], outputs: ['moisture'] }]
					}
				]
			})
		);
		write(
			root,
			'src/routes/api/journal/+server.ts',
			'export async function GET() { return new Response(); }\nexport async function POST() { return new Response(); }'
		);
		const discovered = discoverCatalog(root);
		expect(
			discovered.factories.find((f) => f.name === 'NudgeReminderFactory')?.steps[0]
		).toMatchObject({ id: 'send-nudge', inputs: ['reminderId'], built: true });
		expect(
			discovered.factories.find((f) => f.name === 'FluoraPlantFactory')?.steps[0]
		).toMatchObject({ id: 'water-plant', outputs: ['moisture'], built: true });
		expect(discovered.endpoints).toContainEqual({ path: '/api/journal', methods: ['GET', 'POST'] });
	}));

test('proposes per-component and per-page mappings for a UI page and marks missing factories', () =>
	withTempRepo(({ root }) => {
		writeFactory(
			root,
			'PlantCareFactory',
			{ id: 'water-plant', inputs: ['waterPlant'], outputs: ['moistureLevel'] },
			'executeWaterPlant'
		);
		write(
			root,
			'src/routes/api/notes/+server.ts',
			'export async function POST() { return new Response(); }'
		);
		const card = 'src/components/PlantCard.svelte';
		const page = 'src/pages/PlantGarden.svelte';
		const domElements = [
			{ tag: 'button', selector: '#water-plant', label: 'Water plant', component: card },
			{ tag: 'span', selector: '#moisture', field: 'moistureLevel', component: card },
			{ tag: 'button', selector: '#save-note', label: 'Save note', component: page }
		];
		const proposed = proposeUiWiring(root, {
			kind: 'page',
			'validated target name': 'PlantGarden',
			'plan-shared output': [{ name: 'PlantCard', kind: 'component' }],
			domElements
		});
		const plan = planUi(root, 'PlantGarden', domElements, proposed);
		expect(plan.issues).toEqual([]);
		expect(plan.states.map((s) => s.name)).toEqual(uiStates);
		const bySelector = Object.fromEntries(plan.bindings.map((b) => [b.selector, b]));
		expect(bySelector['#water-plant']).toMatchObject({
			component: card,
			factory: 'PlantCareFactory',
			step: 'water-plant',
			port: 'waterPlant'
		});
		expect(bySelector['#moisture']).toMatchObject({
			component: card,
			factory: 'PlantCareFactory',
			port: 'moistureLevel'
		});
		expect(bySelector['#save-note']).toMatchObject({
			component: page,
			factory: 'NotesFactory',
			moduleSha256: null
		});
		expect(plan.components?.find((c) => c.component === page)?.missingFactories).toEqual([
			'NotesFactory'
		]);
		expect(wiringText(plan)).toContain('PlantCareFactory.water-plant');
		expect(wiringText(plan)).toContain('[missing factory]');
		expect(wiringSheet(plan)).toContain('data-wiring-panel');
	}));

test('UIPlanFactory generates mapping without explicit uiWiring for a UI component and renders Wiring panel + review row', async () =>
	withTempRepo(async ({ root }) => {
		writeFactory(
			root,
			'NudgeFactory',
			{ id: 'snooze-nudge', inputs: ['snooze'], outputs: ['nextFireAt'] },
			'executeSnoozeNudge'
		);
		const run = await runFactory('UIPlanFactory', {
			uiProjectRoot: root,
			inputs: {
				...inputs,
				kind: 'component',
				'target name': 'NudgeCard',
				domElements: [
					{ tag: 'button', selector: '#snooze', label: 'Snooze' },
					{ tag: 'span', selector: '#next-fire', field: 'nextFireAt' },
					{ tag: 'button', selector: '#archive', label: 'Archive reminder' }
				]
			},
			flow: 'plan-ui-mock',
			mock: true,
			env: {},
			outDir: join(root, 'artifacts'),
			sleep: async () => {}
		});
		expect(run.status).toBe('passed');
		expect(run.uiWiring?.issues).toEqual([]);
		expect(run.uiWiring?.missingFactories).toContain('NudgeCardFactory');
		const planJson = JSON.parse(readFileSync(join(root, 'artifacts', 'plan.json'), 'utf8'));
		expect(planJson).toMatchObject({ name: 'NudgeCard', kind: 'component' });
		const bySelector = Object.fromEntries(
			planJson.uiWiring.bindings.map((b: Record<string, unknown>) => [b.selector, b])
		);
		expect(bySelector['#snooze']).toMatchObject({
			component: 'src/components/NudgeCard.svelte',
			factory: 'NudgeFactory',
			step: 'snooze-nudge',
			port: 'snooze'
		});
		expect(bySelector['#next-fire']).toMatchObject({ factory: 'NudgeFactory', port: 'nextFireAt' });
		expect(bySelector['#archive']).toMatchObject({
			factory: 'NudgeCardFactory',
			moduleSha256: null
		});
		await assertSheetLayout(run.uiWiring!.sheet);
	}));

test('discoverCatalog never offers page-shaped or umbrella Hub factories', () => {
	const discovered = discoverCatalog(process.cwd());
	const names = new Set(discovered.factories.map((f) => f.name));
	for (const retired of [
		'HubSettingsPageFactory',
		'HubTasksPageFactory',
		'HubProjectsPageFactory',
		'ProjectDetailFactory',
		'TaskDetailFactory',
		'ProjectsFactory',
		'SettingsFactory',
		'AgentsFactory',
		'PlansFactory',
		'VaultFactory',
		'HomeFactory'
	]) {
		expect(names.has(retired), retired).toBe(false);
	}
	for (const op of ['ReadAgents', 'ReadTasks', 'ReadProject', 'ListProjects', 'ReadPlans', 'ReadRequests']) {
		expect(names.has(op), op).toBe(true);
	}
});

test('assignComponent never assigns page links or tabs to a Shell component', () =>
	withTempRepo(({ root }) => {
		const proposed = proposeUiWiring(root, {
			kind: 'page',
			'validated target name': 'ProjectPageDetail',
			'shared library index': [
				{ name: 'HubPagesShell', path: 'packages/reports/src/built/components/HubPagesShell.svelte' },
				{ name: 'Card', path: 'packages/reports/src/components/explorer-ui/explorer-kit/Card.svelte' }
			],
			domElements: [
				{ tag: 'a', selector: 'a[href="/projects/:id/parts/pages"]', label: 'Pages', route: '/projects/:id/parts/pages' },
				{ tag: 'a', selector: 'a.factory-card', label: 'No screenshot yet Card', route: '/projects/:id/parts/components/:partId' },
				{ tag: 'span', selector: '#pages-count', field: 'Pages' }
			]
		});
		expect(proposed.bindings.length).toBe(3);
		for (const b of proposed.bindings) {
			expect(b.component).not.toContain('HubPagesShell');
			if (b.kind === 'route') expect(b.component).not.toContain('Card.svelte');
		}
	}));

test('proposeUiWiring never invents page-shaped factories for Hub or Explorer targets', () => {
	for (const target of [
		'HubProjectDetailPage',
		'HubRemindersPage',
		'HubSettingsPage',
		'ProjectParts',
		'ProjectPages',
		'ProjectPageDetail',
		'ProjectComponents',
		'ProjectComponentDetail',
		'ProjectFactories',
		'ProjectFactoryDetail'
	]) {
		const proposed = proposeUiWiring(process.cwd(), {
			kind: 'page',
			'validated target name': target,
			domElements: [{ tag: 'button', selector: '#pg-custom-unmatched', label: 'Unmatched action' }]
		});
		for (const b of proposed.bindings) {
			expect(b.factory, `${target} invented ${b.factory}`).not.toMatch(/Factory$/);
		}
	}
});

test('proposeUiWiring resolves Explorer ReadPartsList and ReadPartDetail to page-specific GET endpoints instead of ambiguous/unresolved', () => {
	const list = proposeUiWiring(process.cwd(), {
		kind: 'page',
		'validated target name': 'ProjectFactories',
		artboardDataFields: [{ selector: 'main .factories-grid', field: 'parts', label: 'parts' }]
	});
	expect(list.bindings.find((b) => b.selector === 'main .factories-grid')).toMatchObject({
		factory: 'ReadPartsList',
		step: 'read-parts-list',
		apiRequest: 'GET /api/projects/:projectId/parts/factories'
	});
	const detail = proposeUiWiring(process.cwd(), {
		kind: 'page',
		'validated target name': 'ProjectFactoryDetail',
		artboardDataFields: [{ selector: 'main', field: 'part', label: 'part' }]
	});
	expect(detail.bindings.find((b) => b.selector === 'main')).toMatchObject({
		factory: 'ReadPartDetail',
		step: 'read-part-detail',
		apiRequest: 'GET /api/projects/:projectId/parts/factories/:partId'
	});
});
