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
	expect(body).toContain('HubProjectFactoriesPage');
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
	expect(pagesHtml).toContain('HubProjectFactoriesPage');
	expect(pagesHtml).toContain('HubRemindersPage');

	const componentsHtml = render(HubExplorePartsPage, {
		props: { snapshot, initialTab: 'components' }
	}).body;
	expect(componentsHtml).toContain('CardFrame');
	expect(componentsHtml).toContain('ReminderRow');
});

test('HubExplorePartsPage resolves old registered IDs and new plain names while refusing ambiguous lookups', () => {
	const snapshot = readLiveProjectParts(process.cwd(), 'Harness');

	const pageByPlainName = render(HubExplorePartsPage, {
		props: { snapshot, initialTab: 'pages', initialSelected: 'TasksPage' }
	}).body;
	expect(pageByPlainName).toContain('HubTasksDuetPage details');

	const compByPlainName = render(HubExplorePartsPage, {
		props: { snapshot, initialTab: 'components', initialSelected: 'TaskCard' }
	}).body;
	expect(compByPlainName).toContain('TaskRow details');

	const factoryByPlainName = render(HubExplorePartsPage, {
		props: { snapshot, initialTab: 'factories', initialSelected: 'SignInFactory' }
	}).body;
	expect(factoryByPlainName).toContain('AuthDevicesFactory details');

	const factoryByLegacyId = render(HubExplorePartsPage, {
		props: { snapshot, initialTab: 'factories', initialSelected: 'AuthDevicesFactory' }
	}).body;
	expect(factoryByLegacyId).toContain('AuthDevicesFactory details');

	const ambiguousFactory = render(HubExplorePartsPage, {
		props: { snapshot, initialTab: 'factories', initialSelected: 'Tasks' }
	}).body;
	expect(ambiguousFactory).toContain('Ambiguous part name: Tasks');
	expect(ambiguousFactory).toContain('TasksFactory, TasksServerFactory');
	expect(ambiguousFactory).not.toContain('TasksFactory details');

	const ambiguousPage = render(HubExplorePartsPage, {
		props: { snapshot, initialTab: 'pages', initialSelected: 'SchedulesPage' }
	}).body;
	expect(ambiguousPage).toContain('Ambiguous part name: SchedulesPage');
	expect(ambiguousPage).toContain('HubRemindersPage, HubScheduledPage');
});
