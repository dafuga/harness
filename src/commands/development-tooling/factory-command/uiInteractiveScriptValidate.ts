import type { AST } from 'svelte/compiler';
import ts from 'typescript';
import type { InteractiveScriptInfo, SafeInteractiveTemplateNodes } from './uiInteractiveScriptRules.types';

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

function isInsideKeydownFunction(node: ts.Node): boolean {
	let cur: ts.Node | undefined = node.parent;
	while (cur) {
		if (ts.isFunctionDeclaration(cur) && cur.name && /keydown/i.test(cur.name.text)) return true;
		if (
			(ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) &&
			cur.parent &&
			ts.isVariableDeclaration(cur.parent) &&
			ts.isIdentifier(cur.parent.name) &&
			/keydown/i.test(cur.parent.name.text)
		) {
			return true;
		}
		cur = cur.parent;
	}
	return false;
}

function isAllowedDocumentActiveElementRead(n: ts.Identifier): boolean {
	if (n.text !== 'document' || !isInsideKeydownFunction(n)) return false;
	const parent = n.parent;
	if (
		ts.isPropertyAccessExpression(parent) &&
		parent.expression === n &&
		parent.name.text === 'activeElement' &&
		!(
			ts.isBinaryExpression(parent.parent) &&
			parent.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
			parent.parent.left === parent
		)
	) {
		return true;
	}
	return ts.isTypeOfExpression(parent) && parent.expression === n;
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
			const isReadDocumentActiveElement = isAllowedDocumentActiveElementRead(n);
			if (!isPropName && !isReadDocumentActiveElement) {
				const hint =
					n.text === 'document' || n.text === 'window'
						? `forbidden browser/network/timer API "${n.text}" in interactive <script>; reading document.activeElement is allowed only inside an onkeydown function — to capture the opening button for focus return, read event.currentTarget in the click handler instead of document.activeElement (e.g. let openerEl = $state<HTMLElement | null>(null); function handleOpen(e: MouseEvent) { openerEl = e.currentTarget as HTMLElement | null; } and openerEl?.focus() on close); all other ${n.text}/global/timer/network/storage APIs are forbidden`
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
			if (!name.startsWith('$') && !allowedCallees.has(name) && !localVars.has(name) && !SAFE_BUILTINS.has(name)) {
				onError(n, `call to undeclared function "${name}()" in interactive <script>; call only declared action props, local handlers, or reviewed helpers`);
			}
		}
		ts.forEachChild(n, visit);
	};
	visit(root);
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

function markArrowBody(
	sub: unknown,
	attr: AST.Attribute,
	actionName: string,
	info: InteractiveScriptInfo,
	allowedFns: ReadonlySet<string>,
	safe: SafeInteractiveTemplateNodes
): void {
	if (!sub || typeof sub !== 'object') return;
	if (Array.isArray(sub)) {
		for (const x of sub) markArrowBody(x, attr, actionName, info, allowedFns, safe);
		return;
	}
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
	for (const [k, v] of Object.entries(sn)) {
		if (k !== 'loc' && k !== 'metadata' && k !== 'parent') markArrowBody(v, attr, actionName, info, allowedFns, safe);
	}
}

/** Collect safe template nodes (bind:value, bind:this, handler calls, inline state updates) for interactive components. */
export function collectSafeInteractiveTemplateNodes(
	fragment: AST.Fragment,
	info: InteractiveScriptInfo,
	declaredProps: ReadonlySet<string>,
	safe: SafeInteractiveTemplateNodes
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
					markArrowBody(expr.body, attr, actionName, info, allowedFns, safe);
				}
			}
		}
		for (const [k, v] of Object.entries(node)) if (k !== 'loc' && k !== 'metadata' && k !== 'parent') visit(v);
	};
	visit(fragment);
}
