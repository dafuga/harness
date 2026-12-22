import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubExplorePartsPage from '../../../src/built/pages/HubExplorePartsPage.svelte';
import HubProjectOverviewPage from '../../../src/built/pages/HubProjectOverviewPage.svelte';
import { readLiveProjectParts } from '../../../src/lib/explorer/readLiveProjectParts';

test('HubProjectOverviewPage renders live project counts and main pages', () => {
	const snapshot = readLiveProjectParts(process.cwd(), 'Harness');
	const { body } = render(HubProjectOverviewPage, {
		props: {
			project: snapshot.project,
			counts: snapshot.counts,
			mainPages: snapshot.pages.map((p) => ({ name: p.name, label: p.name, status: p.status }))
		}
	});
	expect(body).toContain('Projects / Harness');
	expect(body).toContain('Pages');
	expect(body).toContain('Components');
	expect(body).toContain('Factories');
	expect(body).toContain('PlansPage');
});

test('HubExplorePartsPage renders live Pages, Components, and Factories tabs from readLiveProjectParts', () => {
	const snapshot = readLiveProjectParts(process.cwd(), 'Harness');
	const factoriesHtml = render(HubExplorePartsPage, {
		props: { snapshot, initialTab: 'factories' }
	}).body;
	expect(factoriesHtml).toContain('ExplorerFactory');
	expect(factoriesHtml).toContain('TasksFactory');

	const pagesHtml = render(HubExplorePartsPage, {
		props: { snapshot, initialTab: 'pages' }
	}).body;
	expect(pagesHtml).toContain('PlansPage');
	expect(pagesHtml).toContain('TasksPage');
	expect(pagesHtml).not.toContain('HubTasksDuetPage');
	expect(pagesHtml).not.toContain('HubRemindersPage');

	const componentsHtml = render(HubExplorePartsPage, {
		props: { snapshot, initialTab: 'components' }
	}).body;
	expect(componentsHtml).toContain('TaskCard');
	expect(componentsHtml).toContain('TaskRow');
	expect(componentsHtml).not.toContain('ReminderRow');
});
