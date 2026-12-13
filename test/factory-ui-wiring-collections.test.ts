import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import {
	typedBindingIssue,
	typedCatalogue
} from '../src/commands/development-tooling/factory-command/uiWiringTypedBind';
import {
	collectionPageKind,
	collectionSpecFor,
	collectionsCommandIssues,
	collectionsInventory,
	collectionsPromptText,
	collectionsStates,
	correctCollectionBindings,
	type CollectionBindingRow
} from '../src/commands/development-tooling/factory-command/uiWiringCollections';
import { withTempRepo } from './support/temporary';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const tasksComponent = 'packages/reports/src/built/pages/HubTasksPage.svelte';
const titles = ['Check tablet layout', 'Set reminder time', 'Restore workspace', 'Test new palette'];

/** Defective sample binding: one scalar id+title prop per artboard row. */
function taskSampleRows(count: number): CollectionBindingRow[] {
	const rows: CollectionBindingRow[] = [
		{
			kind: 'route',
			selector: 'a#pg-tasks',
			label: 'Tasks',
			component: tasksComponent,
			prop: 'tasks',
			factory: 'route',
			step: '/tasks',
			port: 'navigate',
			route: '/tasks',
			apiRequest: 'local only'
		}
	];
	for (let i = 0; i < count; i++) {
		const stem = i === 0 ? 'taskId' : `taskId${i + 1}`;
		rows.push({
			kind: 'field',
			selector: `a#pg-open-task-${i + 1}`,
			label: `Open task ${i + 1}`,
			component: tasksComponent,
			prop: stem,
			factory: 'HubTasksPageFactory',
			step: `load-sample-${i + 1}`,
			port: stem,
			apiRequest: 'local only'
		});
		rows.push({
			kind: 'field',
			selector: `h2#task-title-${i + 1}`,
			label: titles[i % titles.length],
			component: tasksComponent,
			prop: titles[i % titles.length].replace(/\s+/g, ''),
			factory: 'HubTasksPageFactory',
			step: `load-sample-${i + 1}`,
			port: 'title',
			apiRequest: 'local only'
		});
	}
	return rows;
}

const wave = (path: string, content: string) => JSON.stringify({ files: [{ path, content }] });
const projectsSource = [
	'<script lang="ts">',
	"import type { HubProjectsPageProps } from './HubProjectsPage.types';",
	'let {projects,count}: HubProjectsPageProps = $props();',
	'</script>',
	'<main>',
	'<h1 data-field="count">{count}</h1>',
	'<ul data-field="projects">{#each projects as project (project.name)}<li><article><h2>{project.name}</h2><p>{project.state}</p></article></li>{/each}</ul>',
	'</main>'
].join('\n');

test('audit classifies every built Hub page exactly once', () => {
	const pages: Array<[string, string]> = [
		['HubTasksPage', 'list'],
		['HubProjectsPage', 'list'],
		['HubPlansPage', 'list'],
		['HubAgentsPage', 'list'],
		['HubScheduledPage', 'list'],
		['HubVaultPage', 'list'],
		['HubProjectDetailPage', 'merge'],
		['HubRemindersPage', 'passthrough'],
		['HubHomePage', 'passthrough'],
		['HubTaskDetailPage', 'passthrough'],
		['HubSettingsPage', 'passthrough'],
		['HubNeedsYouAnswerPage', 'needs'],
		['HubNeedsYouListPage', 'needs'],
		['HubPagesShell', 'passthrough']
	];
	for (const [page, kind] of pages) expect(collectionPageKind(page), page).toBe(kind);
	expect(collectionSpecFor('HubHomePage')).toBeUndefined();
	expect(collectionSpecFor('HubNeedsYouAnswerPage')).toBeUndefined();
});

test('0, 1 and 9 sample rows all collapse to one typed tasks collection', () => {
	for (const count of [0, 1, 4, 9]) {
		const corrected = correctCollectionBindings('HubTasksPage', taskSampleRows(count));
		const fields = corrected.filter((b) => b.kind === 'field');
		expect(fields.map((b) => b.prop), `rows=${count}`).toEqual(['tasks']);
		expect(fields[0].port).toBe('tasks');
		expect(fields[0].factory).toBe('HubTasksPageFactory');
		expect(fields[0].apiRequest).toBe('GET /api/hub-home');
		expect(corrected.some((b) => /taskId\d/.test(b.prop))).toBe(false);
		expect(corrected.some((b) => b.kind === 'route' && b.route === '/tasks')).toBe(true);
		expect(CollectionsClean(corrected)).toBe(true);
		// Deterministic under shuffling.
		expect(correctCollectionBindings('Tasks', [...taskSampleRows(count)].reverse())).toEqual(
			corrected
		);
	}
	function CollectionsClean(rows: CollectionBindingRow[]) {
		return collectionsCommandIssues('HubTasksPage', rows).length === 0;
	}
});

test('fail-closed issues name sample-numbered props and wrong requests', () => {
	const issues = collectionsCommandIssues('HubTasksPage', taskSampleRows(4)).join('\n');
	expect(issues).toMatch(/sample-numbered/);
	expect(issues).toMatch(/taskId2/);
	const wrong = correctCollectionBindings('HubTasksPage', taskSampleRows(4)).map((b) =>
		b.kind === 'field' ? { ...b, apiRequest: 'GET /api/invented' } : b
	);
	expect(collectionsCommandIssues('HubTasksPage', wrong).join('\n')).toMatch(/GET \/api\/hub-home/);
	const missing = correctCollectionBindings('HubTasksPage', taskSampleRows(4)).filter(
		(b) => b.prop !== 'tasks'
	);
	expect(collectionsCommandIssues('HubTasksPage', missing).join('\n')).toMatch(/tasks/);
});

test('planUi corrects sample rows, retains the collection and explains why', () => {
	withTempRepo((repo) => {
		const samples = taskSampleRows(9);
		const plan = planUi(repo.root, 'HubTasksPage', collectionsInventory(samples), {
			bindings: samples,
			states: collectionsStates()
		});
		expect(plan.bindings.map((b) => b.prop)).toContain('tasks');
		expect(plan.bindings.some((b) => /^taskId\d+$/.test(b.prop))).toBe(false);
		expect(plan.issues.join('\n')).toMatch(/sample-numbered/);
		const clean = correctCollectionBindings('HubTasksPage', samples);
		const cleanPlan = planUi(repo.root, 'HubTasksPage', collectionsInventory(clean), {
			bindings: clean,
			states: collectionsStates()
		});
		expect(cleanPlan.issues).toEqual([]);
		expect(cleanPlan.bindings.map((b) => b.prop)).toContain('tasks');
	});
});

test('every spec collection row is proved by the real Hub typed catalogue', () => {
	const typed = typedCatalogue(repoRoot);
	expect(typed).not.toBeNull();
	if (!typed || 'error' in typed) throw new Error('typed catalogue unresolved');
	for (const target of [
		'HubTasksPage',
		'HubProjectsPage',
		'HubPlansPage',
		'HubAgentsPage',
		'HubScheduledPage',
		'HubVaultPage',
		'HubProjectDetailPage'
	]) {
		const rows = correctCollectionBindings(target, []);
		expect(rows.length, target).toBeGreaterThan(0);
		for (const row of rows) {
			if (row.kind === 'route') continue;
			expect(typedBindingIssue(typed.catalogue, row), `${target} ${row.prop}`).toBeNull();
		}
	}
});

test('projects plan passes the strict source validator with keyed each and count', () => {
	withTempRepo((repo) => {
		const bindings = correctCollectionBindings('HubProjectsPage', []);
		const plan = planUi(repo.root, 'HubProjectsPage', collectionsInventory(bindings), {
			bindings,
			states: collectionsStates()
		});
		expect(plan.issues).toEqual([]);
		expect(plan.bindings.map((b) => b.prop).sort()).toEqual(['count', 'projects']);
		const component = bindings[0].component;
		expect(verifyUi(plan, wave(component, projectsSource))).toEqual([]);
	});
});

test('prompt pins keyed each of all rows, scroll, counts, filters and no forms in cards', () => {
	const text = collectionsPromptText('HubTasksPage');
	for (const needle of [
		'{#each tasks as row (row.itemId)}',
		'overflow',
		'role="search"',
		'no form',
		'9+'
	])
		expect(text).toContain(needle);
	expect(text).not.toMatch(/slice\(0,\s*4\)/);
	expect(collectionsPromptText('HubHomePage')).toBe('');
	expect(collectionsPromptText('HubNeedsYouListPage')).toBe('');
	const states = collectionsStates().map((s) => s.name);
	for (const name of ['loading', 'empty', 'error', 'populated', 'disabled', 'offline'])
		expect(states).toContain(name);
	expect(collectionsStates().find((s) => s.name === 'populated')?.shows).toMatch(/9\+/);
});

test('passthrough targets pass through sorted and unchanged', () => {
	const rows = taskSampleRows(2).map((b) => ({ ...b, component: 'packages/reports/src/built/pages/HubHomePage.svelte' }));
	const corrected = correctCollectionBindings('HubHomePage', rows);
	expect(corrected.map((b) => b.prop)).toEqual(rows.map((b) => b.prop).sort());
	expect(collectionsCommandIssues('HubHomePage', rows)).toEqual([]);
});
