import type { CollectionBindingRow } from '../../src/commands/development-tooling/factory-command/uiWiringCollections';

export const tasksComponent = 'packages/reports/src/built/pages/HubTasksPage.svelte';
export const headingComponent =
	'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte';
export const projectsCatalogComponent =
	'packages/reports/src/components/projects-sessions/hub-home/HubHomeProjectCard.svelte';
export const tasksCatalogComponent =
	'packages/reports/src/components/projects-sessions/hub-home/HubHomeBoardCards.svelte';

const titles = [
	'Check tablet layout',
	'Set reminder time',
	'Restore workspace',
	'Test new palette'
];

export function collectionRow(patch: Partial<CollectionBindingRow>): CollectionBindingRow {
	return {
		kind: 'field',
		selector: 'div.x',
		label: 'X',
		component: tasksComponent,
		prop: 'x',
		factory: 'HubTasksPageFactory',
		step: 'load-sample',
		port: 'x',
		apiRequest: 'local only',
		...patch
	};
}

/** Defective sample binding: one scalar id+title prop per artboard row. */
export function taskSampleRows(count: number): CollectionBindingRow[] {
	const rows = [
		collectionRow({
			kind: 'route',
			selector: 'a#pg-tasks',
			label: 'Tasks',
			prop: 'tasksLink',
			factory: 'route',
			step: '/tasks',
			port: 'navigate',
			route: '/tasks'
		})
	];
	for (let i = 0; i < count; i++) {
		const stem = i === 0 ? 'taskId' : `taskId${i + 1}`;
		const title = titles[i % titles.length];
		rows.push(
			collectionRow({
				selector: `a#pg-open-task-${i + 1}`,
				label: `Open task ${i + 1}`,
				prop: stem,
				port: stem,
				step: `load-sample-${i + 1}`
			}),
			collectionRow({
				selector: `h2#task-title-${i + 1}`,
				label: title,
				prop: title.replace(/\s+/g, ''),
				port: 'title',
				step: `load-sample-${i + 1}`
			})
		);
	}
	return rows;
}

function domTag(r: CollectionBindingRow): string {
	if (r.kind === 'route') return 'a';
	if (r.selector.startsWith('ul')) return 'ul';
	if (r.selector.startsWith('button')) return 'button';
	return 'div';
}

/** DOM-shaped inventory rows, as planningInventory hands to planUi. */
export function domInventory(rows: CollectionBindingRow[]) {
	return rows.map((r) => ({
		tag: domTag(r),
		selector: r.selector,
		label: r.label,
		...(r.kind === 'route' ? { href: r.route ?? r.step } : {}),
		...(r.kind === 'field' ? { field: r.prop } : {}),
		...(r.kind === 'action' ? { action: r.prop } : {})
	}));
}

export function headingRow(): CollectionBindingRow {
	return collectionRow({
		selector: 'h2.section-heading__title',
		label: 'Title',
		component: headingComponent,
		prop: 'title',
		factory: 'HubPagesShellFactory',
		step: 'load-account-identity-name-avatar',
		port: 'title'
	});
}

export function catalogRow(component: string, prop: string): CollectionBindingRow {
	return collectionRow({
		selector: 'div.catalog-list',
		label: prop,
		component,
		prop,
		factory: 'HubPagesShellFactory',
		step: 'load-account-identity-name-avatar',
		port: prop
	});
}

export const waveFiles = (files: Array<{ path: string; content: string }>) =>
	JSON.stringify({ files });

export const projectsSource = [
	'<script lang="ts">',
	"import type { HubProjectsPageProps } from './HubProjectsPage.types';",
	'let {projects,count}: HubProjectsPageProps = $props();',
	'</script>',
	'<main>',
	'<h1 data-field="count">{count}</h1>',
	'<ul data-field="projects">{#each projects as project (project.name)}<li><article><h2>{project.name}</h2><p>{project.state}</p></article></li>{/each}</ul>',
	'</main>'
].join('\n');

export const headingSource = [
	'<script lang="ts">',
	"import type { SectionHeadingProps } from './SectionHeading.types';",
	'let {title}: SectionHeadingProps = $props();',
	'</script>',
	'<h2 data-field="title">{title}</h2>'
].join('\n');

export const catalogSource = [
	'<script lang="ts">',
	"import type { HubHomeProjectCardProps } from './HubHomeProjectCard.types';",
	'let {view}: HubHomeProjectCardProps = $props();',
	'</script>',
	'<div data-field="view">{view}</div>'
].join('\n');
