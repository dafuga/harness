import ts from 'typescript';
import type { z } from 'zod';
import type { InteractiveScriptInfo } from './uiInteractiveScriptRules.types';
import type { wiring } from './uiWiringPlan';

export type { InteractiveScriptInfo, SafeInteractiveTemplateNodes } from './uiInteractiveScriptRules.types';
export { collectSafeInteractiveTemplateNodes, validateInteractiveStatements } from './uiInteractiveScriptValidate';

const SAFE_BUILTINS = new Set([
	'String', 'Number', 'Boolean', 'Array', 'Math', 'Date', 'Error', 'Object', 'Promise', 'encodeURIComponent'
]);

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
