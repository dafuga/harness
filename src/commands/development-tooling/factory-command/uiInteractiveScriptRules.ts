import type { AST } from 'svelte/compiler';
import ts from 'typescript';
import type { z } from 'zod';
import type { wiring } from './uiWiringPlan';

const FORBIDDEN_GLOBALS = new Set([
	'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource',
	'localStorage', 'sessionStorage', 'indexedDB', 'caches',
	'setTimeout', 'setInterval', 'requestAnimationFrame', 'queueMicrotask',
	'eval', 'Function', 'window', 'document', 'globalThis', 'navigator'
]);

const SAFE_BUILTINS = new Set([
	'String', 'Number', 'Boolean', 'Array', 'Math', 'Date', 'Error', 'Object', 'Promise', 'encodeURIComponent'
]);

const FORBIDDEN_FORMAT_METHODS = new Set(['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString', 'toISOString']);

/** True when a plan has reach states or ui-local / interactive actions on this component. */
export function isInteractiveComponent(plan: z.infer<typeof wiring>, path?: string): boolean {
	const hasReach = (plan.states ?? []).some((s) => !('notApplicable' in s) && 'reach' in s && s.reach !== undefined);
	if (hasReach) return true;
	return (plan.bindings ?? []).some(
		(b) =>
			(!path || b.component === path) &&
			((b.kind === 'action' &&
				(b.factory === 'ui-local' ||
					/^(?:toggle|expand|collapse|all|tracker|claude|pending|history|submitAnswer|sendChiefMessage|submitFeedback)/i.test(
						b.prop
					))) ||
				(b.kind === 'field' && /^(?:options|confirm|initialStatus)$/i.test(b.prop)))
	);
}

function isSimpleStateInit(node: ts.Expression): boolean {
	if (
		ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isNumericLiteral(node) ||
		node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword ||
		node.kind === ts.SyntaxKind.NullKeyword || ts.isIdentifier(node)
	) return true;
	if (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand)) return true;
	if (ts.isArrayLiteralExpression(node) && node.elements.length === 0) return true;
	if (ts.isObjectLiteralExpression(node) && node.properties.length === 0) return true;
	if (ts.isPropertyAccessExpression(node)) return isSimpleStateInit(node.expression);
	if (
		ts.isBinaryExpression(node) &&
		(node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
			node.operatorToken.kind === ts.SyntaxKind.BarBarToken)
	) {
		return isSimpleStateInit(node.left) && isSimpleStateInit(node.right);
	}
	return false;
}

export interface InteractiveScriptInfo {
	localStates: Set<string>;
	derivedNames: Set<string>;
	localHandlers: Map<string, Set<string>>;
	bindRefs: Set<string>;
	statePropOrigin: Map<string, string>;
	rawStateDeps: Map<string, Set<string>>;
	derivedPropOrigins: Map<string, Set<string>>;
}

function isRuneCall(expr: ts.Expression | undefined, rune: string): ts.CallExpression | undefined {
	if (!expr || !ts.isCallExpression(expr)) return undefined;
	if (ts.isIdentifier(expr.expression) && expr.expression.text === rune) return expr;
	if (
		ts.isPropertyAccessExpression(expr.expression) &&
		ts.isIdentifier(expr.expression.expression) &&
		expr.expression.expression.text === rune &&
		expr.expression.name.text === 'by'
	) return expr;
	return undefined;
}

function collectFreeIdentifiers(node: ts.Node, out: Set<string>, shadowed: ReadonlySet<string> = new Set()): void {
	if (ts.isTypeNode(node)) return;
	if (ts.isIdentifier(node)) {
		const parent = node.parent;
		const isPropName =
			(ts.isPropertyAccessExpression(parent) && parent.name === node) ||
			(ts.isPropertyAssignment(parent) && parent.name === node) ||
			(ts.isBindingElement(parent) && parent.propertyName === node);
		if (!isPropName && !shadowed.has(node.text) && !SAFE_BUILTINS.has(node.text) && !node.text.startsWith('$')) {
			out.add(node.text);
		}
		return;
	}
	if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
		const next = new Set(shadowed);
		for (const p of node.parameters) {
			if (ts.isIdentifier(p.name)) next.add(p.name.text);
		}
		const addLocals = (n: ts.Node) => {
			if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) next.add(n.name.text);
			ts.forEachChild(n, addLocals);
		};
		addLocals(node.body);
		collectFreeIdentifiers(node.body, out, next);
		return;
	}
	ts.forEachChild(node, (child) => collectFreeIdentifiers(child, out, shadowed));
}

/** Resolve transitive $state/$derived dependencies strictly down to declared $props() names. */
export function resolveDerivedPropOrigins(info: InteractiveScriptInfo, declaredProps: ReadonlySet<string>): void {
	info.derivedPropOrigins.clear();
	for (const name of info.rawStateDeps.keys()) {
		const visited = new Set<string>();
		const origins = new Set<string>();
		const stack = [...(info.rawStateDeps.get(name) ?? [])];
		while (stack.length) {
			const cur = stack.pop()!;
			if (visited.has(cur)) continue;
			visited.add(cur);
			if (declaredProps.has(cur)) {
				origins.add(cur);
				continue;
			}
			const nextDeps = info.rawStateDeps.get(cur);
			if (nextDeps) for (const dep of nextDeps) stack.push(dep);
		}
		if (origins.size) info.derivedPropOrigins.set(name, origins);
	}
}

function collectCalledIdentifiers(node: ts.Node, out: Set<string>): void {
	if (ts.isCallExpression(node)) {
		if (ts.isIdentifier(node.expression)) out.add(node.expression.text);
	}
	ts.forEachChild(node, (child) => collectCalledIdentifiers(child, out));
}

function validateInteractiveBody(
	file: ts.SourceFile,
	root: ts.Node,
	allowedCallees: ReadonlySet<string>,
	onError: (node: ts.Node, message: string) => void
): void {
	const localVars = new Set<string>();
	const collectLocals = (n: ts.Node) => {
		if (ts.isParameter(n) && ts.isIdentifier(n.name)) localVars.add(n.name.text);
		if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) localVars.add(n.name.text);
		if (ts.isCatchClause(n) && n.variableDeclaration && ts.isIdentifier(n.variableDeclaration.name)) {
			localVars.add(n.variableDeclaration.name.text);
		}
		ts.forEachChild(n, collectLocals);
	};
	collectLocals(root);

	const visit = (n: ts.Node) => {
		if (ts.isIdentifier(n) && FORBIDDEN_GLOBALS.has(n.text)) {
			const parent = n.parent;
			const isPropName =
				(ts.isPropertyAccessExpression(parent) && parent.name === n) ||
				(ts.isPropertyAssignment(parent) && parent.name === n);
			const isReadDocumentActiveElement =
				n.text === 'document' &&
				ts.isPropertyAccessExpression(parent) &&
				parent.expression === n &&
				parent.name.text === 'activeElement' &&
				!(
					ts.isBinaryExpression(parent.parent) &&
					parent.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
					parent.parent.left === parent
				);
			if (!isPropName && !isReadDocumentActiveElement) {
				const hint =
					n.text === 'document' || n.text === 'window'
						? `forbidden browser/network/timer API "${n.text}" in interactive <script>; do not use ${n.text} or global listeners — handle Escape via onkeydown on role="dialog" calling close(), manage local focus with bind:this={ref} + ref?.focus(), and read document.activeElement directly (without typeof document) only inside a focus-trap`
						: `forbidden browser/network/timer API "${n.text}" in interactive <script>; use declared action props and local $state instead`;
				onError(n, hint);
			}
		}
		if (ts.isPropertyAccessExpression(n) && FORBIDDEN_FORMAT_METHODS.has(n.name.text)) {
			onError(
				n,
				`data formatting method ".${n.name.text}()" is not allowed in interactive <script>; import { formatTime, timeLabel, displayTime } from '$reports/helpers/strings/formatTime' and call timeLabel(iso) or formatTime(iso) instead of hand-rolling date/time formatters`
			);
		}
		if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
			const name = n.expression.text;
			if (
				!name.startsWith('$') &&
				!allowedCallees.has(name) &&
				!localVars.has(name) &&
				!SAFE_BUILTINS.has(name)
			) {
				onError(n, `call to undeclared function "${name}()" in interactive <script>; call only declared action props, local handlers, or reviewed helpers`);
			}
		}
		ts.forEachChild(n, visit);
	};
	visit(root);
}

/** Parse an interactive <script> statement ($state, $derived, named handler, $effect, or bind:this ref). */
export function parseInteractiveScriptStatement(
	file: ts.SourceFile,
	s: ts.Statement,
	info: InteractiveScriptInfo,
	onError: (node: ts.Node, message: string) => void
): boolean {
	if (ts.isFunctionDeclaration(s) && s.name && ts.isIdentifier(s.name)) {
		const called = new Set<string>();
		if (s.body) collectCalledIdentifiers(s.body, called);
		info.localHandlers.set(s.name.text, called);
		return true;
	}
	if (ts.isExpressionStatement(s) && isRuneCall(s.expression, '$effect')) {
		return true;
	}
	if (ts.isVariableStatement(s) && s.declarationList.declarations.length === 1 && !s.modifiers?.length) {
		const d = s.declarationList.declarations[0];
		if (!ts.isIdentifier(d.name)) return false;
		const name = d.name.text;
		const stateCall = isRuneCall(d.initializer, '$state');
		if (stateCall) {
			if (stateCall.arguments.length === 1 && !isSimpleStateInit(stateCall.arguments[0])) {
				onError(d, `$state() initializer for "${name}" must be a literal or prop value`);
			}
			if (stateCall.arguments.length === 1) {
				const arg = stateCall.arguments[0];
				const origin = ts.isIdentifier(arg)
					? arg.text
					: ts.isBinaryExpression(arg) && ts.isIdentifier(arg.left)
						? arg.left.text
						: undefined;
				if (origin) info.statePropOrigin.set(name, origin);
				const deps = new Set<string>();
				collectFreeIdentifiers(arg, deps);
				if (deps.size) info.rawStateDeps.set(name, deps);
			}
			info.localStates.add(name);
			return true;
		}
		const derivedCall = isRuneCall(d.initializer, '$derived');
		if (derivedCall) {
			info.derivedNames.add(name);
			const deps = new Set<string>();
			for (const arg of derivedCall.arguments) collectFreeIdentifiers(arg, deps);
			if (deps.size) {
				info.rawStateDeps.set(name, deps);
				if (!info.statePropOrigin.has(name)) info.statePropOrigin.set(name, [...deps][0]);
			}
			return true;
		}
		if (d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) {
			const called = new Set<string>();
			collectCalledIdentifiers(d.initializer.body, called);
			info.localHandlers.set(name, called);
			return true;
		}
		if (!d.initializer || d.initializer.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(d.initializer) && d.initializer.text === 'undefined')) {
			info.bindRefs.add(name);
			return true;
		}
	}
	return false;
}

/** Validate all interactive <script> bodies once all props, handlers, and helpers are known. */
export function validateInteractiveStatements(
	file: ts.SourceFile,
	statements: readonly ts.Statement[],
	allowedCallees: ReadonlySet<string>,
	onError: (node: ts.Node, message: string) => void
): void {
	for (const s of statements) {
		validateInteractiveBody(file, s, allowedCallees, onError);
	}
}

/** Collect safe template nodes (bind:value, bind:this, handler calls, inline state updates) for interactive components. */
export function collectSafeInteractiveTemplateNodes(
	fragment: AST.Fragment,
	info: InteractiveScriptInfo,
	declaredProps: ReadonlySet<string>,
	safe: {
		calls: Set<object>;
		arrows: Set<object>;
		events: Set<object>;
		assignments: Set<object>;
		binds: Set<object>;
		handlerActionBindings: Map<object, string>;
	}
): void {
	const allowedRefs = new Set([...info.localStates, ...info.bindRefs]);
	const allowedFns = new Set([...info.localHandlers.keys(), ...declaredProps]);
	const visit = (value: unknown) => {
		if (!value || typeof value !== 'object') return;
		if (Array.isArray(value)) {
			for (const item of value) visit(item);
			return;
		}
		const node = value as Record<string, unknown>;
		if (node.type === 'BindDirective') {
			const name = String(node.name ?? '');
			const expr = node.expression as Record<string, unknown> | undefined;
			if ((name === 'value' || name === 'this') && expr?.type === 'Identifier' && allowedRefs.has(String(expr.name ?? ''))) {
				safe.binds.add(node);
			}
		}
		if (node.type === 'RegularElement') {
			const el = node as unknown as AST.RegularElement;
			const attrs = el.attributes.filter((a): a is AST.Attribute => a.type === 'Attribute');
			const dataAction = attrs.find((a) => a.name === 'data-action');
			const actionName =
				dataAction && Array.isArray(dataAction.value) && dataAction.value.length === 1 && dataAction.value[0].type === 'Text'
					? (dataAction.value[0] as AST.Text).data
					: '';
			for (const attr of attrs) {
				if (!attr.name.toLowerCase().startsWith('on') || Array.isArray(attr.value) || attr.value === true) continue;
				const expr = attr.value.expression as unknown as Record<string, unknown>;
				if (expr?.type === 'Identifier' && typeof expr.name === 'string' && info.localHandlers.has(expr.name)) {
					safe.events.add(attr);
					const called = info.localHandlers.get(expr.name)!;
					if (actionName && called.has(actionName)) safe.handlerActionBindings.set(attr, actionName);
				} else if (expr?.type === 'ArrowFunctionExpression') {
					safe.events.add(attr);
					safe.arrows.add(expr);
					const markInner = (sub: unknown) => {
						if (!sub || typeof sub !== 'object') return;
						if (Array.isArray(sub)) { for (const x of sub) markInner(x); return; }
						const sn = sub as Record<string, unknown>;
						if (sn.type === 'AssignmentExpression') {
							const left = sn.left as Record<string, unknown> | undefined;
							if (left?.type === 'Identifier' && info.localStates.has(String(left.name ?? ''))) safe.assignments.add(sn);
						}
						if (sn.type === 'CallExpression') {
							const callee = sn.callee as Record<string, unknown> | undefined;
							if (callee?.type === 'Identifier' && allowedFns.has(String(callee.name ?? ''))) {
								safe.calls.add(sn);
								if (actionName && callee.name === actionName) safe.handlerActionBindings.set(attr, actionName);
							}
						}
						for (const [k, v] of Object.entries(sn)) if (k !== 'loc' && k !== 'metadata' && k !== 'parent') markInner(v);
					};
					markInner(expr.body);
				}
			}
		}
		for (const [k, v] of Object.entries(node)) if (k !== 'loc' && k !== 'metadata' && k !== 'parent') visit(v);
	};
	visit(fragment);
}
