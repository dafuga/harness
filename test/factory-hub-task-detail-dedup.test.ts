import {
	typedBindingIssue,
	typedCatalogue
} from '../src/commands/development-tooling/factory-command/uiWiringTypedBind';
import { readFileSync } from 'node:fs';
import { parse } from 'svelte/compiler';
import ts from 'typescript';
import { test, expect } from 'vitest';
import {
	missingFactories,
	planUi,
	uiStates
} from '../src/commands/development-tooling/factory-command/uiWiringPlan';

const page = 'packages/reports/src/built/pages/HubTaskDetailPage.svelte';
const typesPath = 'packages/reports/src/built/pages/HubTaskDetailPage.types.ts';
const bareProp = 'allNineLabelsAreVisibleNextILlCheckTheSpacingAroundEachOne';
const currentWorkProp = bareProp + 'CurrentWork';
const latestNoteProp = bareProp + 'LatestNote';
const sharedLabel = 'All nine labels are visible. Next I ll check the spacing around each one.';

const taskFactory = 'TaskDetailFactory';
const localOnly = 'local only';
const field = ([selector, label, prop, step, port]: [string, string, string, string, string]) => ({
	kind: 'field' as const,
	selector,
	label,
	component: page,
	prop,
	factory: taskFactory,
	step,
	port,
	apiRequest: localOnly
});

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
		factory: taskFactory,
		step: 'open-chat',
		port: 'onOpenChat',
		apiRequest: 'POST /api/hub-home/chat'
	},
	field(['main .ny-status', 'Status: Running', 'statusRunning', 'present-card', 'status']),
	field(['main .ny-current-work p', sharedLabel, currentWorkProp, 'read-card', 'currentWork']),
	field(['main .ny-latest-note p', sharedLabel, latestNoteProp, 'read-card', 'latestNote'])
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

test('TaskDetail migrates legacy bindings to operations with distinct current-work and latest-note props', () => {
	const plan = planUi(process.cwd(), 'TaskDetail', inventory, { bindings, states });
	const operations = plan.bindings.filter((b) => b.kind !== 'route');
	for (const row of operations) {
		const chat = row.kind === 'action';
		expect(row.factory).toBe(chat ? 'OpenTaskChat' : 'ReadTaskDetail');
		expect(row.apiRequest).toBe(chat ? 'POST /api/tasks/:id/chat' : 'GET /api/tasks/:id');
	}
	// Unregistered routes must block approval, independently of the two distinct props.
	const typed = typedCatalogue(process.cwd());
	if (!typed || 'error' in typed) throw new Error('Cannot check Hub contracts');
	const errors = operations.map((row) => typedBindingIssue(typed.catalogue, row)).filter(Boolean);
	expect(plan.issues).toEqual(errors);
	expect(missingFactories(plan)).toEqual([]);
	const pageBindings = plan.bindings.filter((b) => b.component === page);
	expect(pageBindings).toHaveLength(6);
	expect(new Set(pageBindings.map((b) => b.prop)).size).toBe(6);
	expect(pageBindings.map((b) => b.prop)).toContain('title');
	expect(pageBindings.map((b) => b.prop)).toContain('currentWork');
	expect(pageBindings.map((b) => b.prop)).toContain('latestNote');
	expect(pageBindings.map((b) => b.prop)).not.toContain(bareProp);
	for (const binding of pageBindings) {
		expect(binding.component).toBe(page);
		if (binding.factory === 'route') continue;
		expect(binding.moduleSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(binding.definitionSha256).toMatch(/^[a-f0-9]{64}$/);
	}
});

type AstNode = {
	type?: string;
	name?: string;
	start?: number;
	data?: string;
	value?: unknown;
	attributes?: AstNode[];
	expression?: AstNode;
	declarations?: AstNode[];
	init?: AstNode;
	callee?: AstNode;
	id?: AstNode;
	properties?: AstNode[];
	key?: AstNode;
	right?: AstNode;
};

function collect(root: unknown, found: AstNode[] = []): AstNode[] {
	if (Array.isArray(root)) for (const child of root) collect(child, found);
	else if (root && typeof root === 'object') {
		const node = root as AstNode;
		if (node.type) found.push(node);
		for (const [key, child] of Object.entries(node))
			if (key !== 'parent' && key !== 'metadata') collect(child, found);
	}
	return found;
}

function attrValues(node: AstNode, name: string): AstNode[] {
	const value = node.attributes?.find((entry) => entry.name === name)?.value;
	if (Array.isArray(value)) return value as AstNode[];
	return value && typeof value === 'object' ? [value] : [];
}
const attrText = (node: AstNode, name: string) =>
	attrValues(node, name)
		.map((part) => part.data ?? '')
		.join('');
const attrExpr = (node: AstNode, name: string) =>
	attrValues(node, name).find((part) => part.type === 'ExpressionTag')?.expression?.name;
const withField = (elements: AstNode[], fieldName: string) =>
	elements.filter((element) => attrText(element, 'data-field') === fieldName);
const elementsOf = (root: unknown) =>
	collect(root).filter((node) => node.type === 'RegularElement');
const exprNames = (root: unknown) =>
	collect(root).flatMap((node) =>
		node.type === 'ExpressionTag' && node.expression?.name ? [node.expression.name] : []
	);

function propEntries(declaration: AstNode) {
	return declaration.init?.callee?.name === '$props' && declaration.id?.type === 'ObjectPattern'
		? (declaration.id.properties ?? [])
		: [];
}
function propDefaults(tree: unknown) {
	const defaults = new Map<string, unknown>();
	for (const declaration of collect(tree)) {
		for (const entry of propEntries(declaration)) {
			if (entry.key?.name)
				defaults.set(entry.key.name, defaultValue(entry.value as AstNode | undefined));
		}
	}
	return defaults;
}
function defaultValue(pattern?: AstNode) {
	return pattern?.type === 'AssignmentPattern' && pattern.right?.type === 'Literal'
		? pattern.right.value
		: undefined;
}
function checkLegacyProps() {
	const types = readFileSync(typesPath, 'utf8');
	const typesFile = ts.createSourceFile(typesPath, types, ts.ScriptTarget.Latest, true);
	const iface = typesFile.statements.find(
		(statement): statement is ts.InterfaceDeclaration =>
			ts.isInterfaceDeclaration(statement) && statement.name.text === 'HubTaskDetailPageProps'
	);
	expect(iface).toBeDefined();
	const members = new Map<string, ts.PropertySignature>();
	for (const member of iface?.members ?? []) {
		if (!ts.isPropertySignature(member)) continue;
		members.set(member.name.getText(typesFile), member);
	}
	for (const prop of [currentWorkProp, latestNoteProp]) {
		expect(members.get(prop)?.questionToken).toBeDefined();
		expect(members.get(prop)?.type?.kind).toBe(ts.SyntaxKind.StringKeyword);
	}
	expect(members.has(bareProp)).toBe(false);
}
test('HubTaskDetailPage consumes both distinct props at their sections with existing sample texts', () => {
	checkLegacyProps();
	const tree = parse(readFileSync(page, 'utf8'), { modern: true });
	const defaults = propDefaults(tree);
	expect(defaults.get(currentWorkProp)).toBe('Checking navigation at 768px');
	expect(defaults.get(latestNoteProp)).toBe(
		'All nine labels are visible. Next I’ll check the spacing around each one.'
	);
	expect(defaults.has(bareProp)).toBe(false);
	expect(exprNames(tree.fragment)).not.toContain(bareProp);

	const elements = elementsOf(tree.fragment);
	const byClass = (token: string) =>
		elements.find((element) => attrText(element, 'class').split(/\s+/).includes(token));
	const currentSection = byClass('ny-current-work');
	const latestSection = byClass('ny-latest-note');
	const currentField = withField(elements, currentWorkProp)[0];
	const latestField = withField(elements, latestNoteProp)[0];
	for (const node of [currentSection, latestSection, currentField, latestField])
		expect(node).toBeDefined();
	const at = (node: AstNode | undefined) => node?.start ?? -1;
	expect(at(currentField)).toBeGreaterThan(at(currentSection));
	expect(at(latestSection)).toBeGreaterThan(at(currentField));
	expect(at(latestField)).toBeGreaterThan(at(latestSection));

	const inSection = (section: AstNode | undefined, fieldName: string) =>
		withField(elementsOf(section), fieldName);
	expect(inSection(currentSection, currentWorkProp)).toHaveLength(1);
	expect(currentField?.name).toBe('h2');
	expect(exprNames(currentField)).toContain(currentWorkProp);
	expect(inSection(latestSection, latestNoteProp)).toHaveLength(1);
	expect(latestField?.name).toBe('p');
	expect(exprNames(latestField)).toContain(latestNoteProp);
	expect(withField(elements, 'statusRunning')).toHaveLength(1);
	const chatButton = elements.find(
		(element) => element.name === 'button' && attrText(element, 'id') === 'pg-open-chat'
	);
	expect(chatButton).toBeDefined();
	expect(chatButton ? attrExpr(chatButton, 'onclick') : undefined).toBe('openChat');
});
