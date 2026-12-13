import { readFileSync } from 'node:fs';
import { test, expect } from 'vitest';
import {
	missingFactories,
	planUi,
	uiStates
} from '../src/commands/development-tooling/factory-command/uiWiringPlan';

const page = 'packages/hub/src/built/pages/HubTaskDetailPage.svelte';
const typesPath = 'packages/hub/src/built/pages/HubTaskDetailPage.types.ts';
const bareProp = 'allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOne';
const currentWorkProp = bareProp + 'CurrentWork';
const latestNoteProp = bareProp + 'LatestNote';
const sharedLabel = 'All nine labels are visible. Next I ll check the spacing around each one.';

const bindings = [
	{
		kind: 'route' as const,
		selector: 'a#pg-tasks',
		label: 'Tasks',
		component: page,
		prop: 'tasks',
		factory: 'route',
		step: '/tasks',
		port: 'navigate',
		route: '/tasks',
		apiRequest: 'local only'
	},
	{
		kind: 'action' as const,
		selector: 'button#pg-open-chat',
		label: 'Open chat',
		component: page,
		prop: 'openChat',
		factory: 'TaskDetailFactory',
		step: 'open-chat',
		port: 'onOpenChat',
		apiRequest: 'POST /api/hub-home/chat'
	},
	{
		kind: 'field' as const,
		selector: 'main .ny-status',
		label: 'Status: Running',
		component: page,
		prop: 'statusRunning',
		factory: 'TaskDetailFactory',
		step: 'present-card',
		port: 'status',
		apiRequest: 'local only'
	},
	{
		kind: 'field' as const,
		selector: 'main .ny-current-work p',
		label: sharedLabel,
		component: page,
		prop: currentWorkProp,
		factory: 'TaskDetailFactory',
		step: 'read-card',
		port: 'currentWork',
		apiRequest: 'local only'
	},
	{
		kind: 'field' as const,
		selector: 'main .ny-latest-note p',
		label: sharedLabel,
		component: page,
		prop: latestNoteProp,
		factory: 'TaskDetailFactory',
		step: 'read-card',
		port: 'latestNote',
		apiRequest: 'local only'
	}
];

const inventory = [
	{ selector: 'a#pg-tasks', label: 'Tasks', route: '/tasks' },
	{ selector: 'button#pg-open-chat', label: 'Open chat', action: 'Open chat' },
	{ selector: 'main .ny-status', label: 'Status: Running', field: 'Status: Running' },
	{ selector: 'main .ny-current-work p', label: sharedLabel, field: sharedLabel },
	{ selector: 'main .ny-latest-note p', label: sharedLabel, field: sharedLabel }
];

const states = uiStates.map((name) =>
	name === 'pending approval'
		? { name, notApplicable: 'No approval control on this page' }
		: { name, when: `TaskDetail ${name}`, shows: `Render ${name} state` }
);

test('single-owner TaskDetail plan verifies with distinct current-work and latest-note props', () => {
	const plan = planUi(process.cwd(), 'TaskDetail', inventory, { bindings, states });
	expect(plan.issues).toEqual([]);
	expect(missingFactories(plan)).toEqual([]);
	expect(plan.bindings).toHaveLength(5);
	expect(new Set(plan.bindings.map((b) => b.prop)).size).toBe(5);
	expect(plan.bindings.map((b) => b.prop)).toContain(currentWorkProp);
	expect(plan.bindings.map((b) => b.prop)).toContain(latestNoteProp);
	expect(plan.bindings.map((b) => b.prop)).not.toContain(bareProp);
	for (const binding of plan.bindings) {
		expect(binding.component).toBe(page);
		if (binding.factory === 'route') continue;
		expect(binding.moduleSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(binding.definitionSha256).toMatch(/^[a-f0-9]{64}$/);
	}
});

test('HubTaskDetailPage consumes both distinct props at their sections with existing sample texts', () => {
	const source = readFileSync(page, 'utf8');
	const types = readFileSync(typesPath, 'utf8');
	expect(types).toContain(`${currentWorkProp}?: string`);
	expect(types).toContain(`${latestNoteProp}?: string`);
	expect(types).not.toContain(`${bareProp}?:`);
	expect(source).toContain(`${currentWorkProp} = "Checking navigation at 768px"`);
	expect(source).toContain(
		`${latestNoteProp} = "All nine labels are visible. Next I’ll check the spacing around each one."`
	);
	expect(source).not.toContain(`{${bareProp}}`);
	const currentAt = source.indexOf('ny-current-work');
	const currentFieldAt = source.indexOf(`data-field="${currentWorkProp}"`);
	const latestAt = source.indexOf('ny-latest-note');
	const latestFieldAt = source.indexOf(`data-field="${latestNoteProp}"`);
	expect(currentAt).toBeGreaterThan(-1);
	expect(currentFieldAt).toBeGreaterThan(currentAt);
	expect(latestAt).toBeGreaterThan(currentFieldAt);
	expect(latestFieldAt).toBeGreaterThan(latestAt);
	expect(source).toContain(`>{${currentWorkProp}}</h2>`);
	expect(source).toContain('data-field="statusRunning"');
	expect(source).toContain('onclick={openChat}');
});
