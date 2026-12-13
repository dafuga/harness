import { test, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { withTempRepo } from './support/temporary';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { mergeInferredProposal } from '../src/commands/development-tooling/factory-command/uiWiringManifest';
import { wiringScreenshotSheet, wiringSheet } from '../src/commands/development-tooling/factory-command/uiWiringSheet';
import { mediaFacts } from '../src/utils/verification-evidence/mediaFacts';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { measureBindings } from '../src/commands/development-tooling/factory-command/uiWiringMeasure';
import inputs from '../output/built-factories/UIPlanFactory/plan-ui-mock.inputs.json';
import {
	statusCard,
	taskBindings,
	taskDomElements,
	taskPage,
	taskResponsibilities,
	taskStates
} from './support/fixtures/ui-wiring-taskdetail.fixture';

function writeFile(root: string, file: string, content: string) {
	const full = join(root, file);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}

test('splits broad existing factory into coherent capability groups, UI-only behaviors, and flags bad bindingRefs', () =>
	withTempRepo(({ root }) => {
		const step = { id: 'read-card', inputs: ['onBack', 'onOpenChat'], outputs: ['project', 'title', 'id', 'agent', 'started', 'currentWork', 'latestNote', 'status', 'mark', 'chatAvailable'] };
		writeFile(root, 'designs/factories/TaskDetailFactory/factory.json', JSON.stringify({ name: 'TaskDetailFactory', steps: [step] }));
		writeFile(root, 'output/built-factories/TaskDetailFactory/steps/read-card/read-card.ts', 'export async function executeReadCard(){return {}}');
		const legacyBindings = taskBindings.map((b) => ({ ...b, step: 'read-card', port: b.prop }));
		const plan = planUi(root, 'TaskDetail', taskDomElements, {
			bindings: legacyBindings,
			states: taskStates,
			responsibilities: {
				...taskResponsibilities,
				page: { ...taskResponsibilities.page, childComponents: [taskPage, statusCard], approvalRequired: false }
			}
		});
		expect(plan.issues).toEqual([]);
		expect(plan.bindings.every((b) => b.factory === 'TaskDetailFactory' && b.moduleSha256)).toBe(true);
		expect(plan.responsibilities?.page.approvalRequired).toBe(true);
		expect(plan.responsibilities?.page.childComponents).toEqual([statusCard]);
		expect(plan.responsibilities?.components[0].inputs).toContain('startedAt');
		expect(plan.responsibilities?.components[0].outputs).toEqual(['onOpenChat']);
		expect(plan.responsibilities?.factories.map((f) => [f.name, f.status, f.approvalRequired])).toEqual([
			['TaskReadFactory', 'proposed-split', true],
			['AgentChatFactory', 'proposed-split', true]
		]);
		const badRef = planUi(root, 'TaskDetail', taskDomElements, {
			bindings: legacyBindings,
			states: taskStates,
			responsibilities: {
				...taskResponsibilities,
				factories: [{ ...taskResponsibilities.factories[0], bindingRefs: ['src/Missing.svelte.ghost'] }]
			}
		});
		expect(badRef.issues).toContain('Unresolved bindingRef src/Missing.svelte.ghost in factory TaskReadFactory');
	}));

test('measureBindings prevents weak partial text matches on short DOM text like avatar A', async () => {
	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
		await page.setContent('<span class="avatar">A</span><button class="open">Open chat</button>');
		const res = await measureBindings(page, [
			{ kind: 'field', selector: 'TaskDetailStatus.id', label: 'Task identifier', component: statusCard, prop: 'id', factory: 'TaskDetailFactory', step: 'read-card', port: 'id', module: 'm.ts', moduleSha256: null, definitionSha256: null },
			{ kind: 'action', selector: '.open', label: 'Open chat', component: statusCard, prop: 'onOpenChat', factory: 'TaskDetailFactory', step: 'open-chat', port: 'onOpenChat', module: 'm.ts', moduleSha256: null, definitionSha256: null }
		]);
		expect(res.matched).toHaveLength(1);
		expect(res.unmatched).toEqual([0]);
		await page.close();
	} finally {
		await browser.close();
	}
});

test('public CLI plan ui generates TaskDetail page (10 markers) + TaskDetailStatus (1..5 markers, 2 supporting)', async () =>
	withTempRepo(async ({ root }) => {
		const inputsFile = join(root, 'inputs.json');
		const fixtureFile = join(root, 'fixture.json');
		const outDir = join(root, 'out');
		writeFileSync(inputsFile, JSON.stringify({ ...inputs, kind: 'page', 'target name': 'TaskDetail', domElements: taskDomElements }));
		writeFileSync(fixtureFile, JSON.stringify({
			'infer-data': { reply: { 'infer-data output: non-visual data and behaviour needs': JSON.stringify({ needs: 'Task detail', uiWiring: { bindings: taskBindings, states: taskStates, responsibilities: taskResponsibilities } }) } }
		}));
		const bunBin = existsSync(join(process.env.HOME ?? '', '.bun/bin/bun')) ? join(process.env.HOME ?? '', '.bun/bin/bun') : 'bun';
		execFileSync(bunBin, ['src/index.ts', 'plan', 'ui', 'TaskDetail', '--mock', '--manifest', 'designs/pages/HubTaskDetailPage.json', '--inputs', inputsFile, '--fixture', fixtureFile, '--out', outDir], { cwd: process.cwd(), stdio: 'pipe' });
		const planJson = JSON.parse(readFileSync(join(outDir, 'plan.json'), 'utf8'));
		expect(planJson.uiWiring.issues).toEqual([]);
		expect(planJson.uiWiring.bindings).toHaveLength(12);
		const views = planJson.uiWiring.views as Array<{ scope: string; title: string; viewport: string; callouts: Array<{ index: number; label: string }>; unmatched?: Array<{ prop: string }> }>;
		for (const pv of views.filter((v) => v.scope === 'page')) {
			expect(pv.callouts).toHaveLength(10);
			expect(pv.unmatched?.map((u) => u.prop)).toEqual(['id', 'chatAvailable']);
		}
		const statusViews = views.filter((v) => v.scope === 'component' && v.title === 'TaskDetailStatus');
		expect(statusViews.map((v) => v.viewport)).toEqual(['desktop', 'tablet', 'phone']);
		for (const sv of statusViews) {
			expect(sv.callouts.map((c) => c.index)).toEqual([1, 2, 3, 4, 5]);
			expect(sv.callouts.map((c) => c.label)).toEqual(['Assigned agent', 'Started', 'Current work', 'Latest visible note', 'Open chat']);
			expect(sv.unmatched?.map((u) => u.prop)).toEqual(['id', 'chatAvailable']);
		}
		const html = readFileSync(join(outDir, 'ui-wiring.html'), 'utf8');
		expect(html).toContain('Pending approvals');
		expect(html).toContain('Factories used');
		expect(html).toContain('TaskReadFactory');
		expect(html).toContain('AgentChatFactory');
		expect(html).not.toContain('data-callout-selector=".ny-back"');
		expect(html).not.toContain('data-legend-unmatched');
		for (const attr of ['data-page-composition', 'data-component-breakdown', 'data-factory-boundaries', 'data-ownership-classification', 'data-approval-requirements']) {
			expect(html).toContain(attr);
		}
		expect(html).toContain('(mock)');
		const compact = wiringScreenshotSheet(planJson.uiWiring);
		expect(compact).toContain('Factories used');
		expect(compact).not.toContain('data-page-composition');
		expect(compact).not.toContain('data-wiring-panel');
		expect(compact).not.toContain('TaskDetailFactory');
		expect(compact).not.toContain('.svelte');
		const pngInfo = mediaFacts(readFileSync(join(outDir, 'ui-wiring.png')), 'image/png');
		expect(pngInfo).toMatchObject({ kind: 'image', width: 1440 });
	}), 15000);

test('flags omitted components, factories, and ownership, requires approval, and labels component scope', () =>
	withTempRepo(({ root }) => {
		const emptyResp = { page: { component: taskPage, owns: ['Page'], navigation: [], childComponents: [statusCard], approvalRequired: false }, components: [], factories: [], ownership: [], approvals: [] };
		const pagePlan = planUi(root, 'TaskDetail', taskDomElements, { bindings: taskBindings, states: taskStates, responsibilities: emptyResp });
		expect(pagePlan.issues.join('\n')).toContain(`Missing component breakdown entry for ${statusCard}`);
		expect(pagePlan.issues).toContain('Missing capability factory breakdown');
		expect(pagePlan.issues).toContain('Missing ownership classification for .ny-back');
		expect(pagePlan.responsibilities?.approvals.some((a) => a.kind === 'page')).toBe(true);
		const compPlan = planUi(root, 'TaskDetailStatus', taskDomElements.slice(5), { kind: 'component', bindings: taskBindings.slice(5), states: taskStates, responsibilities: { ...emptyResp, page: { ...emptyResp.page, component: statusCard, childComponents: [] } } });
		expect(compPlan.issues).toContain('Missing component responsibility breakdown entry');
		expect(compPlan.responsibilities?.approvals.some((a) => a.kind === 'component' && a.target === statusCard)).toBe(true);
		expect(wiringSheet({ ...compPlan, kind: 'component' })).toContain('Component scope');
		const missingLive = mergeInferredProposal(root, { kind: 'page', 'target name': 'TaskDetail', domElements: taskDomElements }, undefined);
		const missingPlan = planUi(root, 'TaskDetail', taskDomElements, missingLive);
		expect(missingPlan.issues).toContain('Needs review: planner omitted structured responsibility proposal');
		expect(missingPlan.responsibilities).toBeUndefined();
	}));
