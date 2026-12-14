import type { AST } from 'svelte/compiler';
import { z } from 'zod';
import { literal, reference, walk } from './uiWiringSourceAst';
import type { SafeActionSets } from './uiWiringSource.types';

export const eventNames = new Set([
	'onclick',
	'onsubmit',
	'onchange',
	'oninput',
	'onkeydown',
	'onkeyup',
	'onpointerdown',
	'onpointerup',
	'ontoggle'
]);

const named = (name: string) => z.object({ type: z.literal('Identifier'), name: z.literal(name) });
const rowId = z.object({
	type: z.literal('MemberExpression'),
	computed: z.literal(false),
	object: named('row'),
	property: named('id')
});
const taskLoop = z.object({ expression: named('tasks'), context: named('row'), key: rowId });
const taskHref = z.object({
	type: z.literal('BinaryExpression'),
	operator: z.literal('+'),
	left: z.object({ type: z.literal('Literal'), value: z.literal('/tasks/') }),
	right: z.object({ type: z.literal('CallExpression'), callee: named('encodeURIComponent'), arguments: z.tuple([rowId]) })
});

function isRowOrRowIdArg(arg: Record<string, unknown> | undefined, eachVars: ReadonlySet<string>): boolean {
	if (arg?.type === 'Identifier' && eachVars.has(String(arg.name ?? ''))) return true;
	const obj = arg?.object as Record<string, unknown> | undefined;
	const prop = arg?.property as Record<string, unknown> | undefined;
	return (
		arg?.type === 'MemberExpression' &&
		arg.computed === false &&
		arg.optional !== true &&
		obj?.type === 'Identifier' &&
		eachVars.has(String(obj.name ?? '')) &&
		prop?.type === 'Identifier' &&
		/^(?:id|[a-z]+Id)$/i.test(String(prop.name ?? ''))
	);
}

export function safeRowActionCall(
	attr: AST.Attribute,
	action: string,
	eachVars: ReadonlySet<string>
): { arrow: object; call: object } | undefined {
	if (attr.name !== 'onclick' || Array.isArray(attr.value) || attr.value === true) return undefined;
	const arrow = attr.value.expression as unknown as Record<string, unknown>;
	if (arrow?.type !== 'ArrowFunctionExpression' || arrow.async === true) return undefined;
	if (!Array.isArray(arrow.params) || arrow.params.length !== 0) return undefined;
	const call = arrow.body as Record<string, unknown> | undefined;
	const callee = call?.callee as Record<string, unknown> | undefined;
	if (call?.type !== 'CallExpression' || call.optional === true) return undefined;
	if (callee?.type !== 'Identifier' || callee.name !== action) return undefined;
	const args = call.arguments as Array<Record<string, unknown>> | undefined;
	if (!Array.isArray(args) || args.length !== 1) return undefined;
	return isRowOrRowIdArg(args[0], eachVars) ? { arrow, call } : undefined;
}

function isValidChildActionArg(
	arg: Record<string, unknown> | undefined,
	paramNames: ReadonlySet<string>,
	eachVars: ReadonlySet<string>
): boolean {
	if (!arg) return false;
	if (arg.type === 'Identifier' && typeof arg.name === 'string') {
		return paramNames.has(arg.name) || eachVars.has(arg.name);
	}
	if (arg.type === 'MemberExpression' && arg.computed === false && arg.optional !== true) {
		const obj = arg.object as Record<string, unknown> | undefined;
		const prop = arg.property as Record<string, unknown> | undefined;
		return (
			obj?.type === 'Identifier' &&
			typeof obj.name === 'string' &&
			(paramNames.has(obj.name) || eachVars.has(obj.name)) &&
			prop?.type === 'Identifier'
		);
	}
	return false;
}

export function safeChildActionArrow(
	attr: AST.Attribute,
	allowedActions: ReadonlySet<string>,
	eachVars: ReadonlySet<string>
): { arrow: object; call: object; action: string } | undefined {
	if (Array.isArray(attr.value) || attr.value === true) return undefined;
	const arrow = attr.value.expression as unknown as Record<string, unknown>;
	if (arrow?.type !== 'ArrowFunctionExpression' || arrow.async === true || !Array.isArray(arrow.params)) return undefined;
	const paramNames = new Set<string>();
	for (const p of arrow.params as Array<Record<string, unknown>>) {
		if (p?.type !== 'Identifier' || typeof p.name !== 'string') return undefined;
		paramNames.add(p.name);
	}
	const call = arrow.body as Record<string, unknown> | undefined;
	const callee = call?.callee as Record<string, unknown> | undefined;
	if (call?.type !== 'CallExpression' || call.optional === true) return undefined;
	if (callee?.type !== 'Identifier' || typeof callee.name !== 'string' || !allowedActions.has(callee.name)) return undefined;
	const args = call.arguments as Array<Record<string, unknown>> | undefined;
	if (!Array.isArray(args) || !args.every((a) => isValidChildActionArg(a, paramNames, eachVars))) return undefined;
	return { arrow, call, action: callee.name };
}

function collectComponentChildActions(
	node: Record<string, unknown>,
	allowedChildActions: ReadonlySet<string>,
	eachVars: ReadonlySet<string>,
	safe: SafeActionSets
) {
	const attrs = (Array.isArray(node.attributes) ? node.attributes : []).filter(
		(a): a is AST.Attribute => Boolean(a && typeof a === 'object' && (a as { type?: string }).type === 'Attribute')
	);
	for (const attr of attrs) {
		const match = safeChildActionArrow(attr, allowedChildActions, eachVars);
		if (match) {
			safe.arrows.add(match.arrow);
			safe.calls.add(match.call);
			safe.forwardedActions?.add(match.action);
		}
	}
}

export function collectSafeRowActions(
	fragment: AST.Fragment,
	expected: Set<string>,
	safe: SafeActionSets,
	seedVars: ReadonlySet<string> = new Set(),
	allowedChildActions: ReadonlySet<string> = new Set()
) {
	const visit = (value: unknown, eachVars: Set<string>) => {
		if (!value || typeof value !== 'object') return;
		if (Array.isArray(value)) {
			for (const item of value) visit(item, eachVars);
			return;
		}
		const node = value as Record<string, unknown>;
		if (node.type === 'EachBlock') {
			const ctx = node.context as Record<string, unknown> | undefined;
			const next = ctx?.type === 'Identifier' && typeof ctx.name === 'string' ? new Set([...eachVars, ctx.name]) : eachVars;
			visit(node.expression, eachVars);
			visit(node.body, next);
			visit(node.fallback, eachVars);
			return;
		}
		if (node.type === 'Component' && allowedChildActions.size > 0) {
			collectComponentChildActions(node, allowedChildActions, eachVars, safe);
		}
		if (node.type === 'RegularElement' && eachVars.size > 0) {
			const el = node as unknown as AST.RegularElement;
			const attrs = el.attributes.filter((a) => a.type === 'Attribute');
			const action = literal(attrs.find((a) => a.name === 'data-action'));
			const events = attrs.filter((a) => a.name.toLowerCase().startsWith('on'));
			if (action && expected.has('action ' + action) && events.length === 1 && !attrs.some((a) => ['href', 'formaction', 'action'].includes(a.name))) {
				const match = safeRowActionCall(events[0], action, eachVars);
				if (match) {
					safe.arrows.add(match.arrow);
					safe.calls.add(match.call);
					safe.events.add(events[0]);
				}
			}
		}
		for (const [k, item] of Object.entries(node)) {
			if (!['loc', 'metadata', 'parent'].includes(k)) visit(item, eachVars);
		}
	};
	visit(fragment, new Set(seedVars));
}

export function wiredEvent(action: string, events: AST.Attribute[], attrs: AST.Attribute[], safeEvents: Set<object>) {
	return (
		action &&
		events.length === 1 &&
		eventNames.has(events[0].name) &&
		(reference(events[0]) === action || safeEvents.has(events[0])) &&
		!attrs.some((a) => ['href', 'formaction', 'action'].includes(a.name))
	);
}

export function mark(seen: Set<string>, key: string, issues: string[]) {
	if (seen.has(key)) issues.push('Duplicate binding ' + key);
	seen.add(key);
}

export function plannedTaskLinks(fragment: AST.Fragment, safeCalls: Set<object>) {
	const links = new Set<object>();
	walk(fragment, (node) => {
		if (node.type !== 'EachBlock' || !taskLoop.safeParse(node).success) return;
		walk(node.body, (child) => {
			if (child.type !== 'RegularElement' || child.name !== 'a') return;
			const anchor = child as unknown as AST.RegularElement;
			const href = anchor.attributes.find((attr): attr is AST.Attribute => attr.type === 'Attribute' && attr.name === 'href');
			if (!href || Array.isArray(href.value) || href.value === true) return;
			const expr = href.value.expression;
			if (expr.type !== 'BinaryExpression' || !taskHref.safeParse(expr).success) return;
			safeCalls.add(expr.right);
			links.add(anchor);
		});
	});
	return links;
}
