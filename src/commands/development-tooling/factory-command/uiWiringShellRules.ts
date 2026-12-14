// @harness-uid u_kw7hf3onif
import type { AST } from 'svelte/compiler';
import ts from 'typescript';

const PURE_METHODS = new Set([
	'trim', 'trimStart', 'trimEnd', 'slice', 'charAt', 'toUpperCase', 'toLowerCase',
	'toLocaleUpperCase', 'toLocaleLowerCase', 'includes', 'startsWith', 'endsWith',
	'replace', 'replaceAll', 'split', 'substring', 'padStart', 'padEnd', 'join',
	'concat', 'at', 'indexOf', 'lastIndexOf', 'filter', 'map', 'find', 'some',
	'every', 'flatMap', 'toString', 'toFixed', 'toLocaleString', 'toLocaleDateString',
	'toLocaleTimeString', 'format', 'getTime', 'isNaN'
]);
const PURE_ARRAY_CALLBACK_METHODS = new Set(['filter', 'map', 'find', 'some', 'every', 'flatMap']);
const PURE_GLOBAL_CALLS = new Set(['String', 'Number', 'Boolean', 'encodeURIComponent', 'decodeURIComponent']);
const PURE_STATIC_CALLS: Record<string, ReadonlySet<string>> = {
	Array: new Set(['isArray', 'from']),
	Math: new Set(['max', 'min', 'round', 'floor', 'ceil', 'abs']),
	Number: new Set(['isFinite', 'isNaN', 'isInteger']),
	Date: new Set(['parse']),
	Object: new Set(['keys', 'values', 'entries']),
	Intl: new Set(['DateTimeFormat', 'NumberFormat'])
};

const LOCAL_STATE_NAME_RE =
	/(?:open|expanded|collapsed|filter|tab|selected|choice|confirm|active|steps)/i;

function isSimpleLiteralExpr(arg: ts.Expression): boolean {
	return (
		arg.kind === ts.SyntaxKind.FalseKeyword ||
		arg.kind === ts.SyntaxKind.TrueKeyword ||
		arg.kind === ts.SyntaxKind.NullKeyword ||
		ts.isStringLiteral(arg) ||
		ts.isNoSubstitutionTemplateLiteral(arg) ||
		ts.isNumericLiteral(arg)
	);
}

/** Allow `let <name> = $state(<literal>)` (optionally typed) for shell toggles or planned UI toggle/filter/selection state. */
export function parseShellLocalToggleState(s: ts.Statement, requireUiStateName = false): string | undefined {
	if (!ts.isVariableStatement(s) || s.declarationList.declarations.length !== 1 || s.modifiers?.length)
		return undefined;
	const d = s.declarationList.declarations[0];
	if (!ts.isIdentifier(d.name) || !d.initializer || !ts.isCallExpression(d.initializer)) return undefined;
	if (!ts.isIdentifier(d.initializer.expression) || d.initializer.expression.text !== '$state') return undefined;
	if (d.initializer.arguments.length !== 1) return undefined;
	if (!isSimpleLiteralExpr(d.initializer.arguments[0])) return undefined;
	if (requireUiStateName && !LOCAL_STATE_NAME_RE.test(d.name.text)) return undefined;
	return d.name.text;
}

function attrLiteral(el: AST.RegularElement, name: string): string {
	const attr = el.attributes.find((a): a is AST.Attribute => a.type === 'Attribute' && a.name === name);
	if (!attr || !Array.isArray(attr.value) || attr.value.length !== 1 || attr.value[0].type !== 'Text') return '';
	return attr.value[0].data;
}

function walkAst(value: unknown, visit: (node: Record<string, unknown>) => void): void {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (const item of value) walkAst(item, visit);
		return;
	}
	const node = value as Record<string, unknown>;
	visit(node);
	for (const [k, v] of Object.entries(node)) {
		if (!['loc', 'metadata', 'parent'].includes(k)) walkAst(v, visit);
	}
}

function exprReadsProp(value: unknown, prop: string): boolean {
	let found = false;
	walkAst(value, (n) => {
		if (n.type === 'Identifier' && n.name === prop) found = true;
	});
	return found;
}

function matchesTargetSelector(
	el: AST.RegularElement,
	selector: string,
	pos: { nthOfType: number; nthChild: number }
): boolean {
	const tail = selector.trim().split(/\s+/).pop() ?? '';
	if (!tail) return false;
	const tagMatch = /^([a-z][a-z0-9-]*)/i.exec(tail);
	if (tagMatch && el.name.toLowerCase() !== tagMatch[1].toLowerCase()) return false;
	const nthOfType = /:nth-of-type\((\d+)\)/i.exec(tail);
	if (nthOfType && pos.nthOfType !== Number(nthOfType[1])) return false;
	const nthChild = /:nth-child\((\d+)\)/i.exec(tail);
	if (nthChild && pos.nthChild !== Number(nthChild[1])) return false;
	const idMatch = /#([A-Za-z0-9_-]+)/.exec(tail);
	const classMatches = [...tail.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((m) => m[1]);
	if (!idMatch && !classMatches.length) return false;
	if (idMatch && attrLiteral(el, 'id') !== idMatch[1]) return false;
	if (classMatches.length) {
		const classes = new Set(attrLiteral(el, 'class').split(/\s+/).filter(Boolean));
		if (classMatches.some((cls) => !classes.has(cls))) return false;
	}
	return true;
}

function walkElementsWithPosition(
	fragment: AST.Fragment | undefined,
	visit: (el: AST.RegularElement, pos: { nthOfType: number; nthChild: number }) => void
): void {
	if (!fragment || !Array.isArray(fragment.nodes)) return;
	let childIdx = 0;
	const typeCounts = new Map<string, number>();
	for (const node of fragment.nodes as unknown as Array<Record<string, unknown>>) {
		if (node.type === 'RegularElement') {
			const el = node as unknown as AST.RegularElement;
			childIdx += 1;
			const tag = el.name.toLowerCase();
			const typeIdx = (typeCounts.get(tag) ?? 0) + 1;
			typeCounts.set(tag, typeIdx);
			visit(el, { nthOfType: typeIdx, nthChild: childIdx });
			walkElementsWithPosition(el.fragment, visit);
		} else {
			for (const key of ['body', 'consequent', 'alternate', 'fallback', 'fragment']) {
				const sub = node[key] as AST.Fragment | undefined;
				if (sub && typeof sub === 'object' && Array.isArray((sub as { nodes?: unknown }).nodes)) {
					walkElementsWithPosition(sub, visit);
				}
			}
		}
	}
}

function collectRenderedStaticText(fragment: AST.Fragment | undefined, out: string[]): void {
	if (!fragment || !Array.isArray(fragment.nodes)) return;
	for (const child of fragment.nodes as unknown as Array<Record<string, unknown>>) {
		if (child.type === 'Text' && typeof child.data === 'string' && child.data.trim()) {
			out.push(child.data.trim());
		} else if (child.type === 'RegularElement') {
			collectRenderedStaticText((child as unknown as AST.RegularElement).fragment, out);
		}
	}
}

/**
 * General code-part rule: an element targeted by a `kind: "field"` binding may not render
 * static literal text copied from the design without a dynamic `{...}` reference to its bound prop.
 */
export function checkBoundFieldLiterals(
	fragment: AST.Fragment,
	bindings: ReadonlyArray<{ kind: string; selector: string; component: string; prop: string }>,
	path: string,
	issues: string[]
): void {
	const fieldBindings = bindings.filter((b) => b.component === path && b.kind === 'field' && b.selector.trim());
	if (!fieldBindings.length) return;
	walkElementsWithPosition(fragment, (el, pos) => {
		for (const b of fieldBindings) {
			if (!matchesTargetSelector(el, b.selector, pos)) continue;
			const staticTexts: string[] = [];
			collectRenderedStaticText(el.fragment, staticTexts);
			if (!staticTexts.length) continue;
			let hasDynamicProp = false;
			walkAst(el, (child) => {
				if (
					(child.type === 'ExpressionTag' && exprReadsProp(child.expression, b.prop)) ||
					(child.type === 'EachBlock' && exprReadsProp(child.expression, b.prop)) ||
					(child.type === 'IfBlock' && exprReadsProp(child.test, b.prop))
				) {
					hasDynamicProp = true;
				}
			});
			if (!hasDynamicProp) {
				issues.push(
					`Bound field "${b.prop}" (${b.selector}) renders static literal text ("${staticTexts[0].slice(0, 30)}") instead of dynamic data from {${b.prop}}`
				);
			}
		}
	});
}

function isSafePureCall(node: Record<string, unknown>): boolean {
	if (node.type !== 'CallExpression') return false;
	const callee = node.callee as Record<string, unknown> | undefined;
	if (callee?.type === 'Identifier' && typeof callee.name === 'string') {
		return PURE_GLOBAL_CALLS.has(callee.name);
	}
	if (callee?.type !== 'MemberExpression' || callee.computed === true) return false;
	const prop = callee.property as Record<string, unknown> | undefined;
	if (prop?.type !== 'Identifier' || typeof prop.name !== 'string') return false;
	const obj = callee.object as Record<string, unknown> | undefined;
	if (obj?.type === 'Identifier' && typeof obj.name === 'string' && obj.name in PURE_STATIC_CALLS) {
		return PURE_STATIC_CALLS[obj.name].has(prop.name);
	}
	return PURE_METHODS.has(prop.name);
}

function isSafePureNew(node: Record<string, unknown>): boolean {
	if (node.type !== 'NewExpression') return false;
	const callee = node.callee as Record<string, unknown> | undefined;
	if (callee?.type === 'Identifier' && callee.name === 'Date') return true;
	if (
		callee?.type === 'MemberExpression' &&
		callee.computed !== true &&
		(callee.object as Record<string, unknown> | undefined)?.type === 'Identifier' &&
		(callee.object as Record<string, unknown>).name === 'Intl' &&
		(callee.property as Record<string, unknown> | undefined)?.type === 'Identifier' &&
		PURE_STATIC_CALLS.Intl.has(String((callee.property as Record<string, unknown>).name))
	)
		return true;
	return false;
}

/** Format a human-readable glue violation including the offending CallExpression callee name. */
export function formatGlueIssue(node: Record<string, unknown>): string {
	if (node.type === 'CallExpression') {
		const callee = node.callee as Record<string, unknown> | undefined;
		if (callee?.type === 'Identifier' && typeof callee.name === 'string') {
			return `Hand-written glue: CallExpression (${callee.name}) — pass a declared action prop directly (e.g. ${callee.name}={${callee.name}}) or call it with only the loop record/id (e.g. () => ${callee.name}(row)) without extra logic`;
		}
		if (
			callee?.type === 'MemberExpression' &&
			(callee.property as Record<string, unknown> | undefined)?.type === 'Identifier'
		) {
			return `Hand-written glue: CallExpression (.${String((callee.property as Record<string, unknown>).name)}) — avoid inline method calls in templates; format dates with timeLabel(...) or render bound fields directly`;
		}
	}
	if (node.type === 'ArrowFunctionExpression') {
		return 'Hand-written glue: ArrowFunctionExpression — pass a declared action prop directly (e.g. onclick={actionProp} or openChat={openChat}) or use a simple arrow calling only a declared action prop with the loop record or its own parameters';
	}
	return `Hand-written glue: ${String(node.type)} — keep templates declarative using only bound props, {#each}/{#if}, and declared action props`;
}

function isSimpleValueExpr(expr: Record<string, unknown> | undefined): boolean {
	if (!expr) return false;
	if (expr.type === 'Literal' || expr.type === 'Identifier') return true;
	return (
		expr.type === 'MemberExpression' &&
		expr.computed === false &&
		(expr.object as Record<string, unknown> | undefined)?.type === 'Identifier' &&
		(expr.property as Record<string, unknown> | undefined)?.type === 'Identifier'
	);
}

function isToggleAssignment(expr: Record<string, unknown> | undefined, localStates: ReadonlySet<string>): boolean {
	if (!expr || expr.type !== 'AssignmentExpression' || expr.operator !== '=') return false;
	const left = expr.left as Record<string, unknown> | undefined;
	const right = expr.right as Record<string, unknown> | undefined;
	if (left?.type !== 'Identifier' || typeof left.name !== 'string' || !localStates.has(left.name)) return false;
	if (isSimpleValueExpr(right)) return true;
	return (
		right?.type === 'UnaryExpression' &&
		right.operator === '!' &&
		(right.argument as Record<string, unknown> | undefined)?.type === 'Identifier' &&
		(right.argument as Record<string, unknown>).name === left.name
	);
}

function isActionCall(expr: Record<string, unknown> | undefined, action: string): Record<string, unknown> | undefined {
	const inner = expr?.type === 'ChainExpression' ? (expr.expression as Record<string, unknown>) : expr;
	if (!inner || inner.type !== 'CallExpression') return undefined;
	const callee = inner.callee as Record<string, unknown> | undefined;
	if (callee?.type !== 'Identifier' || callee.name !== action) return undefined;
	const args = Array.isArray(inner.arguments) ? (inner.arguments as Array<Record<string, unknown>>) : [];
	if (args.length === 0) return inner;
	return args.length === 1 && isSimpleValueExpr(args[0]) ? inner : undefined;
}

/** Collect safe pure formatting/collection calls, Date/Intl constructors, and shell local toggle handlers. */
export function collectSafeShellNodes(
	fragment: AST.Fragment,
	localStates: ReadonlySet<string>,
	expected: ReadonlySet<string>,
	safe: {
		calls: Set<object>;
		arrows: Set<object>;
		events: Set<object>;
		assignments: Set<object>;
		news?: Set<object>;
	}
): void {
	walkAst(fragment, (node) => {
		if (isSafePureCall(node)) {
			safe.calls.add(node);
			const callee = node.callee as Record<string, unknown> | undefined;
			const method =
				callee?.type === 'MemberExpression'
					? String((callee.property as Record<string, unknown> | undefined)?.name ?? '')
					: '';
			const args = Array.isArray(node.arguments) ? (node.arguments as Array<Record<string, unknown>>) : [];
			if (
				PURE_ARRAY_CALLBACK_METHODS.has(method) &&
				args[0]?.type === 'ArrowFunctionExpression' &&
				(args[0].body as Record<string, unknown> | undefined)?.type !== 'BlockStatement'
			) {
				safe.arrows.add(args[0]);
			}
		}
		if (safe.news && isSafePureNew(node)) safe.news.add(node);
		if (!localStates.size || node.type !== 'RegularElement') return;
		const el = node as unknown as AST.RegularElement;
		const action = attrLiteral(el, 'data-action');
		if (!action || !expected.has('action ' + action)) return;
		const events = el.attributes.filter(
			(a): a is AST.Attribute => a.type === 'Attribute' && a.name.toLowerCase().startsWith('on')
		);
		if (events.length !== 1 || events[0].name !== 'onclick') return;
		const val = Array.isArray(events[0].value) ? events[0].value[0] : events[0].value;
		if (!val || val === true || val.type !== 'ExpressionTag') return;
		const arrow = val.expression as unknown as Record<string, unknown>;
		if (arrow.type !== 'ArrowFunctionExpression' || !Array.isArray(arrow.params) || arrow.params.length !== 0)
			return;
		const body = arrow.body as Record<string, unknown> | undefined;
		if (isToggleAssignment(body, localStates)) {
			safe.arrows.add(arrow);
			safe.assignments.add(body!);
			safe.events.add(events[0]);
			return;
		}
		if (body?.type !== 'BlockStatement' || !Array.isArray(body.body) || !body.body.length || body.body.length > 2)
			return;
		let toggleNode: Record<string, unknown> | undefined;
		let callNode: Record<string, unknown> | undefined;
		for (const stmt of body.body as Array<Record<string, unknown>>) {
			if (stmt.type !== 'ExpressionStatement') return;
			const expr = stmt.expression as Record<string, unknown> | undefined;
			if (!toggleNode && isToggleAssignment(expr, localStates)) toggleNode = expr;
			else if (!callNode) {
				const matched = isActionCall(expr, action);
				if (!matched) return;
				callNode = matched;
			} else return;
		}
		if (!toggleNode) return;
		safe.arrows.add(arrow);
		safe.assignments.add(toggleNode);
		if (callNode) safe.calls.add(callNode);
		safe.events.add(events[0]);
	});
}
