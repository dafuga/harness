import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import ProjectPartGroups from '../../src/components/projects-sessions/hub-home/ProjectPartGroups.svelte';
import { groupProjectParts } from '../../src/lib/projects-sessions/hub-home/projectPartGroups';
import type { ProjectPart } from '../../src/lib/projects-sessions/hub-home/ProjectsFactory.types';

const part = (
	id: string,
	category: ProjectPart['category'] = 'Pages',
	work?: ProjectPart['work']
): ProjectPart => ({
	id,
	title: id.replace(/([a-z])([A-Z])/g, '$1 $2'),
	category,
	status: 'Source',
	summary: '',
	work
});

test('groups Harness pages into the prototype domain groups in prototype order with work counts', () => {
	const groups = groupProjectParts(
		[
			part('VaultPage'),
			part('TasksPage', 'Pages', { running: 1, queued: 0 }),
			part('PlansPage', 'Pages', { running: 0, queued: 1 }),
			part('SchedulesPage'),
			part('HomePage', 'Pages', { running: 0, queued: 1 }),
			part('ProjectsPage')
		],
		'Pages',
		true
	);
	expect(groups.map((g) => [g.title, g.parts.length, g.workCount])).toEqual([
		['Home and navigation', 1, 1],
		['Tasks, plans and schedules', 3, 2],
		['Projects, prototypes and parts', 1, 0],
		['Vault and protected browser', 1, 0]
	]);
});

test('groups components by prototype component categories and factories by factory area', () => {
	const compGroups = groupProjectParts(
		[
			part('AppShell', 'Components'),
			part('TaskCard', 'Components'),
			part('CustomThing', 'Components')
		],
		'Components',
		true
	);
	expect(compGroups.map((g) => g.title)).toEqual(['Layout', 'Cards', 'Others']);

	const facGroups = groupProjectParts(
		[part('TasksFactory', 'Factories'), part('VaultFactory', 'Factories')],
		'Factories',
		true
	);
	expect(facGroups.map((g) => g.title)).toEqual([
		'Tasks, plans and schedules',
		'Vault and protected browser'
	]);
});

test('groups start closed by default and auto-open when searching or filtering by work', () => {
	const parts = [
		part('HomePage', 'Pages', { running: 0, queued: 1 }),
		part('TasksPage', 'Pages', { running: 1, queued: 0 })
	];
	const closed = render(ProjectPartGroups, {
		props: {
			parts,
			category: 'Pages',
			isCatalog: true,
			autoOpen: false,
			onOpen: () => {}
		}
	}).body;
	expect(closed).toContain('Home and navigation');
	expect(closed).toContain('Tasks, plans and schedules');
	expect(closed).toContain('1 with work');
	expect(closed).toContain('aria-expanded="false"');
	expect(closed).not.toContain('data-part="PartCard"');

	const opened = render(ProjectPartGroups, {
		props: {
			parts,
			category: 'Pages',
			isCatalog: true,
			autoOpen: true,
			onOpen: () => {}
		}
	}).body;
	expect(opened).toContain('aria-expanded="true"');
	expect(opened).toContain('data-part="PartCard"');
});
