import { expect, test } from 'vitest';
import { findExplorerPart } from '../../src/routes/api/[...path]/hub-projection-service/hub-explorer-parts/hubExplorerParts';
import { explorerData as data } from '../support/hubExplorerPartsInventory';

test('overview counts only derived listed parts and changed items', () => {
	expect(data.overview).toMatchObject({
		status: 'ready',
		counts: { pages: 1, components: 1, factories: 1, changed: 1, planned: 0, withPlan: 1 }
	});
	expect(data.overview.changedParts).toEqual([
		expect.objectContaining({ id: 'hub.page.projects', category: 'pages' })
	]);
	expect(data.pages).toHaveLength(1);
	expect(data.factories).toEqual([
		expect.objectContaining({
			id: 'HomeFactory',
			stepCount: 1,
			apiRequests: ['GET /api/hub-home'],
			mockModes: ['local-fake'],
			consumerCount: 1,
			approved: true,
			built: true,
			status: 'passed'
		})
	]);
});

test('page detail carries composition, plan sheet, previews, states and tests without prompt text', () => {
	const detail = findExplorerPart(data, 'pages', 'hub.page.projects');
	if (!('route' in detail)) throw new Error('page detail expected');
	expect(detail.route).toBe('/projects');
	expect(detail.composition).toEqual({ level: 'page', uses: ['hub.component.card'] });
	expect(detail.componentsUsed).toEqual([
		expect.objectContaining({ id: 'hub.component.card', via: 'import' })
	]);
	expect(detail.plan?.lifecycle).toBe('approved');
	expect(detail.plan?.versions[0].images.map((img) => img.viewport)).toEqual([
		'desktop',
		'tablet',
		'mobile'
	]);
	expect(detail.plan?.versions[0].approvalCurrent).toBe(true);
	expect(detail.previews.recorded).toEqual({
		scenario: 'hub-projects-states',
		state: 'ready',
		viewport: 'desktop'
	});
	expect(detail.states).toEqual([
		expect.objectContaining({ id: 'ready', scenarioId: 'hub-projects-states' })
	]);
	expect(detail.declaredTests).toEqual([
		expect.objectContaining({ testId: 'hub-projects-ready', runner: 'vitest' })
	]);
	expect(detail.factoryCallouts).toEqual([
		{ factory: 'HomeFactory', stepUnitId: 'service.homefactory-load-value', via: 'contract' }
	]);
	expect(detail.verification).toBe('unknown');
	expect(JSON.stringify(data)).not.toContain('SECRET PROMPT');
	expect(JSON.stringify(data)).not.toContain('SECRET NOTES');
});

test('component detail carries contract, usage, ownership and screenshot metadata', () => {
	const detail = findExplorerPart(data, 'components', 'hub.component.card');
	if (!('inputs' in detail)) throw new Error('component detail expected');
	expect(detail.inputs).toEqual([
		{ name: 'title', type: 'string', required: true, description: 'Card title' }
	]);
	expect(detail.usage).toEqual([
		expect.objectContaining({ id: 'hub.page.projects', direction: 'used-by', via: 'import' })
	]);
	expect(detail.factories).toEqual([
		{ name: 'HomeFactory', stepUnitIds: ['hub.component.card'], firstWriter: 'HomeFactory' }
	]);
	expect(detail.screenshots.design).toEqual([]);
	expect(detail.screenshots.recorded?.viewport).toBe('tablet');
});

test('factory detail carries steps, consumers, tests, mock mode, mode and projectName', () => {
	const detail = findExplorerPart(data, 'factories', 'HomeFactory');
	if (!('steps' in detail)) throw new Error('factory detail expected');
	expect(detail.projectName).toBe(data.projectId);
	expect(detail.mode).toBe('mock');
	expect(detail.steps).toEqual([
		expect.objectContaining({
			id: 'load-value',
			name: null,
			inputs: ['hubHome'],
			outputs: ['value'],
			apiRequest: 'GET /api/hub-home',
			mockMode: 'local-fake',
			placement: 'server'
		})
	]);
	expect(detail.interface.errors).toEqual(['MALFORMED_REQUEST']);
	expect(detail.stepUnitIds).toEqual(['service.homefactory-load-value']);
	expect(detail.consumers).toEqual([expect.objectContaining({ unitId: 'hub.page.projects' })]);
	expect(detail.tests).toEqual([
		expect.objectContaining({ testId: 'home-load-value', scenarioId: 'home-factory-check' })
	]);
	expect(detail.lastRun).toEqual({ status: 'passed', steps: [{ id: 'load-value', passed: true }] });
	expect(data.overview.projectName).toBe(data.projectId);
	expect(data.pages[0]?.projectName).toBe(data.projectId);
	expect(data.components[0]?.projectName).toBe(data.projectId);
	expect(data.factories[0]?.projectName).toBe(data.projectId);
});

test('unknown, traversal and cross-kind ids are not found', () => {
	for (const [kind, partId] of [
		['pages', '../secret'],
		['pages', 'hub.component.card'],
		['pages', 'no.such.page'],
		['factories', 'homefactory'],
		['factories', 'HomeFactory/steps/load-value'],
		['components', '']
	] as const) {
		expect(() => findExplorerPart(data, kind, partId)).toThrow();
	}
});
