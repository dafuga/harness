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

function expectGardenPageRollup(plan: ReturnType<typeof planUi>) {
	const card = 'src/components/PlantCard.svelte';
	const page = 'src/pages/PlantGarden.svelte';
	expect(plan.pages).toHaveLength(1);
	expect(plan.pages?.[0]).toMatchObject({
		page: 'PlantGarden',
		components: [card, page],
		factories: ['PlantCareFactory', 'NotesFactory'],
		missingFactories: ['NotesFactory']
	});
	expect(plan.pages?.[0].actions).toContain(`${card} waterPlant -> PlantCareFactory.water-plant`);
	expect(plan.pages?.[0].actions).toContain(`${page} saveNote -> NotesFactory.submit-notes`);
	expect(plan.pages?.[0].fields).toContain(`${card} moistureLevel -> PlantCareFactory.water-plant`);
	expect(plan.pages?.[0].routes).toEqual([]);
	expect(wiringText(plan)).toContain('## Page factory mapping');
	expect(wiringText(plan)).toContain('PlantGarden');
	expect(wiringSheet(plan)).toContain('data-page-mapping');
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
		expectGardenPageRollup(plan);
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
		expect(planJson.uiWiring.pages ?? []).toEqual([]);
		expect(readFileSync(run.uiWiring!.sheet, 'utf8')).not.toContain('data-page-mapping');
		await assertSheetLayout(run.uiWiring!.sheet);
	}));
