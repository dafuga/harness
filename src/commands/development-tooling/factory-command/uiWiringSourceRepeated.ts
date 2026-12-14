import type { AST } from 'svelte/compiler';
import { readsIdentifier, reference } from './uiWiringSourceAst';

function argShape(arg: Record<string, unknown> | undefined): string {
	if (!arg) return 'none';
	if (arg.type === 'Identifier') return 'ident';
	if (arg.type === 'MemberExpression' && arg.computed === false && arg.property && typeof arg.property === 'object') {
		const prop = (arg.property as { name?: string }).name ?? '';
		return prop ? `prop:${prop}` : 'prop';
	}
	if (arg.type === 'ObjectExpression' && Array.isArray(arg.properties)) {
		const keys = arg.properties
			.map((p: Record<string, unknown>) => {
				const k = p.key as { name?: string; value?: string } | undefined;
				return String(k?.name ?? k?.value ?? '');
			})
			.filter(Boolean)
			.sort();
		return `obj:${keys.join(',')}`;
	}
	return String(arg.type ?? 'other');
}

/** Classify the payload shape of an action event binding so repeated buttons must agree on payload shape. */
export function actionPayloadShape(
	action: string,
	events: readonly AST.Attribute[],
	handlerActionBindings?: ReadonlyMap<object, string>
): string {
	if (events.length !== 1) return `multi:${events.length}`;
	const ev = events[0];
	if (reference(ev) === action) return 'ref';
	if (!Array.isArray(ev.value) && ev.value !== true) {
		const expr = ev.value.expression as unknown as Record<string, unknown>;
		if (expr?.type === 'ArrowFunctionExpression') {
			const body = expr.body as Record<string, unknown> | undefined;
			if (body?.type === 'CallExpression' && Array.isArray(body.arguments)) {
				const args = body.arguments as Array<Record<string, unknown>>;
				return `call(${args.map(argShape).join(',')})`;
			}
		}
	}
	if (handlerActionBindings?.get(ev) === action) return 'handler';
	return 'other';
}

/** Allow repeating the same planned action across elements iff every occurrence uses the same payload shape. */
export function recordPlannedAction(
	seen: Set<string>,
	actionShapes: Map<string, string> | undefined,
	action: string,
	shape: string,
	issues: string[]
): void {
	const key = 'action ' + action;
	const prev = actionShapes?.get(action);
	if (seen.has(key) && prev !== undefined && prev !== shape) {
		issues.push(`Duplicate binding ${key} with incompatible payload shape (${prev} vs ${shape})`);
		return;
	}
	seen.add(key);
	actionShapes?.set(action, shape);
}

/** Return true when a geometry/state field is read in style/class/aria/data attributes or class:/style: directives. */
export function readsFieldFromAttrsOrDirectives(
	node: AST.RegularElement,
	attrs: readonly AST.Attribute[],
	field: string
): boolean {
	for (const a of attrs) {
		const isStateOrStyle =
			a.name === 'style' ||
			a.name === 'class' ||
			a.name.startsWith('aria-') ||
			(a.name.startsWith('data-') && a.name !== 'data-field');
		if (!isStateOrStyle || a.value === true) continue;
		const parts = Array.isArray(a.value) ? a.value : [a.value];
		for (const part of parts) {
			if (part.type === 'ExpressionTag' && readsIdentifier(part.expression, field)) return true;
		}
	}
	for (const a of node.attributes) {
		if (a.type === 'ClassDirective' || a.type === 'StyleDirective') {
			const expr = (a as unknown as { expression?: unknown }).expression;
			if (expr && readsIdentifier(expr as Parameters<typeof readsIdentifier>[0], field)) return true;
			const val = (a as unknown as { value?: unknown }).value;
			const parts = Array.isArray(val) ? val : val ? [val] : [];
			for (const part of parts) {
				if (part && typeof part === 'object' && (part as { type?: string }).type === 'ExpressionTag') {
					const inner = (part as { expression?: unknown }).expression;
					if (inner && readsIdentifier(inner as Parameters<typeof readsIdentifier>[0], field)) return true;
				}
			}
		}
	}
	return false;
}
