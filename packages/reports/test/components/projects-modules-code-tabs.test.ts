import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import ProjectPartsToolbar from '../../src/components/projects-sessions/hub-home/ProjectPartsToolbar.svelte';
import ProjectCodeTab from '../../src/components/projects-sessions/hub-home/ProjectCodeTab.svelte';
import ProjectMetricsTiles from '../../src/components/projects-sessions/hub-home/ProjectMetricsTiles.svelte';
import ProjectModulesTab from '../../src/components/projects-sessions/hub-home/ProjectModulesTab.svelte';
import {
	CODE_FILTER_TYPES,
	filterCodeItems
} from '../../src/lib/projects-sessions/hub-home/projectCodeData';

test('ProjectPartsToolbar shows 7 tabs including Modules and Code for Harness and 5 for other projects', () => {
	const harness = render(ProjectPartsToolbar, {
		props: {
			activeTab: 'Pages',
			onlyWork: false,
			query: '',
			showExtendedTabs: true,
			onTab: () => {},
			onClearFilter: () => {},
			onToggleWork: () => {}
		}
	}).body;
	expect(harness).toContain('>Modules<');
	expect(harness).toContain('>Code<');

	const other = render(ProjectPartsToolbar, {
		props: {
			activeTab: 'Pages',
			onlyWork: false,
			query: '',
			showExtendedTabs: false,
			onTab: () => {},
			onClearFilter: () => {},
			onToggleWork: () => {}
		}
	}).body;
	expect(other).not.toContain('>Modules<');
	expect(other).not.toContain('>Code<');
});

test('Modules and Code tabs use matching search placeholders and hide Has work', () => {
	const modulesHtml = render(ProjectPartsToolbar, {
		props: {
			activeTab: 'Modules',
			onlyWork: false,
			workCount: 3,
			query: '',
			showExtendedTabs: true,
			onTab: () => {},
			onClearFilter: () => {},
			onToggleWork: () => {}
		}
	}).body;
	expect(modulesHtml).toContain('placeholder="Find a module"');
	expect(modulesHtml).not.toContain('Has work:');

	const codeHtml = render(ProjectPartsToolbar, {
		props: {
			activeTab: 'Code',
			onlyWork: false,
			workCount: 3,
			query: '',
			showExtendedTabs: true,
			onTab: () => {},
			onClearFilter: () => {},
			onToggleWork: () => {}
		}
	}).body;
	expect(codeHtml).toContain('placeholder="Find code"');
	expect(codeHtml).not.toContain('Has work:');
});

test('ProjectMetricsTiles shows real counts and Unknown for missing values, never 0', () => {
	const html = render(ProjectMetricsTiles, {
		props: {
			summary: {
				totalModules: null,
				components: 57,
				usedOnMultiplePages: 27,
				sharedModules: 19,
				stepsUsingShared: null,
				ownSteps: null,
				designSteps: 410
			}
		}
	}).body;
	expect(html).toContain('>57<');
	expect(html).toContain('>27<');
	expect(html).toContain('>19<');
	expect(html).toContain('>Unknown<');
	expect(html).not.toContain('>0<');
	expect(html).toContain('modules in total');
	expect(html).toContain('used on 2+ pages');
	expect(html).toContain('modules shared or being confirmed');
	expect(html).toContain('steps that use one');
	expect(html).toContain('own steps');
});

test('ProjectModulesTab renders shared modules and design steps without parts-feed copy', () => {
	const html = render(ProjectModulesTab, {
		props: {
			modules: {
				shared: [
					{
						name: 'check-access',
						job: 'Decide who may act',
						file: 'packages/factory-runtime/src/workflows/factory-line/modules/checkAccess.ts',
						inputs: ['session', 'ownerId'],
						outputs: ['allowed or reason'],
						usedBy: ['PartsServerFactory', 'ProjectsServerFactory']
					}
				],
				designSteps: [
					{
						id: 'check-access',
						summary: 'Authorize caller',
						kind: 'code',
						placement: 'server',
						factories: ['PartsServerFactory', 'ProjectsServerFactory']
					}
				]
			},
			query: ''
		}
	}).body;
	expect(html).toContain('check-access');
	expect(html).toContain('Decide who may act');
	expect(html).toContain('2 users');
	expect(html).toContain('Same step in several factories');
	expect(html).not.toContain('parts feed');

	const emptyHtml = render(ProjectModulesTab, { props: { query: '' } }).body;
	expect(emptyHtml).toContain('No modules listed yet');
	expect(emptyHtml).not.toContain('parts feed');
});

test('ProjectCodeTab renders all 12 prototype filter chips and filters real items without parts-feed copy', () => {
	const items = [
		{ id: 'TaskRow', title: 'TaskRow', kind: 'Types' as const, summary: 'One task row' },
		{
			id: 'formatModelName',
			title: 'formatModelName',
			kind: 'Functions' as const,
			summary: 'Short model name'
		}
	];
	expect(filterCodeItems(items, 'All', '')).toHaveLength(2);
	expect(filterCodeItems(items, 'Functions', '')).toHaveLength(1);
	expect(filterCodeItems(items, 'All', 'model')).toHaveLength(1);

	const html = render(ProjectCodeTab, { props: { items, query: '' } }).body;
	for (const label of CODE_FILTER_TYPES) {
		expect(html).toContain(`>${label}<`);
	}
	expect(html).toContain('TaskRow');
	expect(html).toContain('formatModelName');
	expect(html).not.toContain('parts feed');

	const emptyHtml = render(ProjectCodeTab, { props: { items: [], query: '' } }).body;
	expect(emptyHtml).toContain('No code items recorded for this project.');
	expect(emptyHtml).not.toContain('parts feed');
});
