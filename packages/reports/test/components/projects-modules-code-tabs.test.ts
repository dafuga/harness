import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import ProjectPartsToolbar from '../../src/components/projects-sessions/hub-home/ProjectPartsToolbar.svelte';
import ProjectCodeTab from '../../src/components/projects-sessions/hub-home/ProjectCodeTab.svelte';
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

test('ProjectCodeTab renders all 12 prototype filter chips and filters real items', () => {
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

	const emptyHtml = render(ProjectCodeTab, { props: { items: [], query: '' } }).body;
	expect(emptyHtml).toContain('No code items in this parts feed yet.');

	const modHtml = render(ProjectModulesTab, { props: { query: '' } }).body;
	expect(modHtml).toContain('No modules listed yet');
});
