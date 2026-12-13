import { readFileSync } from 'node:fs';
import { parse } from 'svelte/compiler';
import ts from 'typescript';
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

type AstNode = {
	type?: string;
	name?: string;
	start?: number;
	data?: string;
	attributes?: AstNode[];
	expression?: AstNode;
	value?: unknown;
};

type PropPatternEntry = {
	key?: { name?: string };
	value?: { type?: string; right?: { type?: string; value?: unknown } };
};

type ScriptStatement = {
	type?: string;
	declarations?: Array<{
		init?: { callee?: { name?: string } };
		id?: { type?: string; properties?: PropPatternEntry[] };
	}>;
};

function walkAst(node: unknown, visitNode: (node: AstNode) => void): void {
	if (!node || typeof node !== 'object') return;
	if (Array.isArray(node)) {
		for (const child of node) walkAst(child, visitNode);
		return;
	}
	const record = node as AstNode;
	if (record.type) visitNode(record);
	for (const [key, child] of Object.entries(record)) {
		if (key === 'parent' || key === 'metadata') continue;
		walkAst(child, visitNode);
	}
}

function attributeParts(element: AstNode, name: string): AstNode[] | undefined {
	const attribute = element.attributes?.find((entry) => entry.name === name);
	if (!attribute) return undefined;
	if (Array.isArray(attribute.value)) return attribute.value as AstNode[];
	return attribute.value && typeof attribute.value === 'object'
		? [attribute.value as AstNode]
		: undefined;
}

function attributeText(element: AstNode, name: string): string | undefined {
	const parts = attributeParts(element, name);
	return parts?.map((part) => (typeof part.data === 'string' ? part.data : '')).join('');
}

function attributeExpression(element: AstNode, name: string): string | undefined {
	return attributeParts(element, name)?.find((part) => part.type === 'ExpressionTag')?.expression
		?.name;
}

function elementsWithField(root: unknown, field: string): AstNode[] {
	const found: AstNode[] = [];
	walkAst(root, (node) => {
		if (node.type === 'RegularElement' && attributeText(node, 'data-field') === field)
			found.push(node);
	});
	return found;
}

function expressionNames(root: unknown): string[] {
	const names: string[] = [];
	walkAst(root, (node) => {
		if (node.type === 'ExpressionTag' && node.expression?.name) names.push(node.expression.name);
	});
	return names;
}

function propDefaults(tree: unknown): Map<string, unknown> {
	const body = ((tree as { instance?: { content: { body: unknown } } | null }).instance?.content
		.body ?? []) as unknown as ScriptStatement[];
	const defaults = new Map<string, unknown>();
	for (const statement of body) {
		if (statement.type !== 'VariableDeclaration') continue;
		for (const declaration of statement.declarations ?? []) {
			if (declaration.init?.callee?.name !== '$props') continue;
			if (declaration.id?.type !== 'ObjectPattern') continue;
			for (const entry of declaration.id.properties ?? []) {
				const key = entry.key?.name;
				if (!key) continue;
				defaults.set(
					key,
					entry.value?.type === 'AssignmentPattern' && entry.value.right?.type === 'Literal'
						? entry.value.right.value
						: undefined
				);
			}
		}
	}
	return defaults;
}

test('HubTaskDetailPage consumes both distinct props at their sections with existing sample texts', () => {
	const source = readFileSync(page, 'utf8');
	const types = readFileSync(typesPath, 'utf8');
	const typesFile = ts.createSourceFile(typesPath, types, ts.ScriptTarget.Latest, true);
	const iface = typesFile.statements.find(
		(statement) =>
			ts.isInterfaceDeclaration(statement) && statement.name.text === 'HubTaskDetailPageProps'
	);
	expect(iface).toBeDefined();
	const members = new Map(
		(iface?.members ?? [])
			.filter((member) => ts.isPropertySignature(member))
			.map((member) => [member.name.getText(typesFile), member] as const)
	);
	for (const prop of [currentWorkProp, latestNoteProp]) {
		expect(members.get(prop)?.questionToken).toBeDefined();
		expect(members.get(prop)?.type?.kind).toBe(ts.SyntaxKind.StringKeyword);
	}
	expect(members.has(bareProp)).toBe(false);

	const tree = parse(source, { modern: true });
	const defaults = propDefaults(tree);
	expect(defaults.get(currentWorkProp)).toBe('Checking navigation at 768px');
	expect(defaults.get(latestNoteProp)).toBe(
		'All nine labels are visible. Next I’ll check the spacing around each one.'
	);
	expect(defaults.has(bareProp)).toBe(false);
	expect(expressionNames(tree.fragment)).not.toContain(bareProp);

	const elements: AstNode[] = [];
	walkAst(tree.fragment, (node) => {
		if (node.type === 'RegularElement') elements.push(node);
	});
	const byClass = (token: string) =>
		elements.find((element) =>
			(attributeText(element, 'class') ?? '').split(/\s+/).includes(token)
		);
	const currentSection = byClass('ny-current-work');
	const latestSection = byClass('ny-latest-note');
	const currentField = elementsWithField(tree.fragment, currentWorkProp)[0];
	const latestField = elementsWithField(tree.fragment, latestNoteProp)[0];
	expect(currentSection).toBeDefined();
	expect(latestSection).toBeDefined();
	expect(currentField).toBeDefined();
	expect(latestField).toBeDefined();
	const currentAt = currentSection?.start ?? -1;
	const currentFieldAt = currentField?.start ?? -1;
	const latestAt = latestSection?.start ?? -1;
	const latestFieldAt = latestField?.start ?? -1;
	expect(currentAt).toBeGreaterThan(-1);
	expect(currentFieldAt).toBeGreaterThan(currentAt);
	expect(latestAt).toBeGreaterThan(currentFieldAt);
	expect(latestFieldAt).toBeGreaterThan(latestAt);

	expect(elementsWithField(currentSection, currentWorkProp)).toHaveLength(1);
	expect(currentField?.name).toBe('h2');
	expect(expressionNames(currentField)).toContain(currentWorkProp);
	expect(elementsWithField(latestSection, latestNoteProp)).toHaveLength(1);
	expect(latestField?.name).toBe('p');
	expect(expressionNames(latestField)).toContain(latestNoteProp);
	expect(elementsWithField(tree.fragment, 'statusRunning')).toHaveLength(1);
	const chatButton = elements.find(
		(element) => element.name === 'button' && attributeText(element, 'id') === 'pg-open-chat'
	);
	expect(chatButton).toBeDefined();
	expect(chatButton ? attributeExpression(chatButton, 'onclick') : undefined).toBe('openChat');
});
