import ts from 'typescript';
import type { HubRealCtx, PathEnv, PathHelper } from './factoryHubRealCalls.types';
import { hubRealTypesFail } from './factoryHubRealType';

const PATH_RE = /^\/[A-Za-z0-9\-._~%]+(?:\/(?:[A-Za-z0-9\-._~%]+|:[A-Za-z][A-Za-z0-9_-]*))*$/;

export function literalString(ctx: HubRealCtx, node: ts.Node | undefined): string | undefined {
	if (!node) return undefined;
	if (ts.isStringLiteral(node)) return node.text;
	const type = ctx.checker.getTypeAtLocation(node);
	if ((type.flags & ts.TypeFlags.StringLiteral) === 0) return undefined;
	const value = (type as ts.StringLiteralType).value;
	return typeof value === 'string' ? value : undefined;
}

function isParameter(ctx: HubRealCtx, node: ts.Identifier): boolean {
	const symbol = ctx.checker.getSymbolAtLocation(node);
	return !!symbol?.declarations?.some((d) => ts.isParameter(d));
}

function unwrapParens(node: ts.Expression): ts.Expression {
	let cur = node;
	while (ts.isParenthesizedExpression(cur)) cur = cur.expression;
	return cur;
}

function isAsyncFn(decl: PathHelper): boolean {
	return !!decl.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword);
}

function helperDeclaration(sf: ts.SourceFile, name: string): PathHelper | undefined {
	for (const s of sf.statements) {
		if (ts.isFunctionDeclaration(s) && s.name?.text === name) return s;
		if (!ts.isVariableStatement(s) || (s.declarationList.flags & ts.NodeFlags.Const) === 0) continue;
		for (const d of s.declarationList.declarations) {
			if (!ts.isIdentifier(d.name) || d.name.text !== name || !d.initializer) continue;
			const init = unwrapParens(d.initializer);
			if (ts.isArrowFunction(init)) return init;
		}
	}
	return undefined;
}

function helperReturn(decl: PathHelper): ts.Expression | undefined {
	if (!decl.body || isAsyncFn(decl)) return undefined;
	if (!ts.isBlock(decl.body)) return decl.body;
	const returns = decl.body.statements.filter(ts.isReturnStatement);
	return decl.body.statements.length === 1 && returns.length === 1 ? returns[0]?.expression : undefined;
}

function evalCallPath(
	ctx: HubRealCtx,
	node: ts.CallExpression,
	sf: ts.SourceFile,
	env: PathEnv,
	depth: number
): string | undefined {
	if (!ts.isIdentifier(node.expression)) return undefined;
	const callee = node.expression.text;
	if (callee === 'encodeURIComponent') {
		const arg = node.arguments.length === 1 ? node.arguments[0] : undefined;
		if (!arg || !ts.isIdentifier(arg)) return undefined;
		const resolved = evalPath(ctx, arg, sf, env, depth + 1);
		return resolved && !resolved.includes('/') ? resolved : undefined;
	}
	const decl = helperDeclaration(sf, callee);
	const returned = decl ? helperReturn(decl) : undefined;
	if (!decl || !returned || node.arguments.length !== decl.parameters.length) return undefined;
	const inner: PathEnv = new Map();
	for (let i = 0; i < decl.parameters.length; i += 1) {
		const param = decl.parameters[i];
		if (!param || param.dotDotDotToken || !ts.isIdentifier(param.name)) return undefined;
		inner.set(param.name.text, node.arguments[i]);
	}
	return evalPath(ctx, returned, sf, inner, depth + 1);
}

/** Statically evaluate a client path expression from actual AST code; unprovable paths return undefined. */
function evalPath(
	ctx: HubRealCtx,
	node: ts.Node,
	sf: ts.SourceFile,
	env: PathEnv,
	depth: number
): string | undefined {
	if (depth > 6) return undefined;
	if (ts.isStringLiteral(node)) return node.text;
	if (ts.isParenthesizedExpression(node)) return evalPath(ctx, node.expression, sf, env, depth + 1);
	if (ts.isTemplateExpression(node)) {
		const parts = [node.head.text];
		for (const span of node.templateSpans) {
			const value = evalPath(ctx, span.expression, sf, env, depth + 1);
			if (value === undefined) return undefined;
			parts.push(value, span.literal.text);
		}
		return parts.join('');
	}
	if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
		const left = evalPath(ctx, node.left, sf, env, depth + 1);
		const right = left === undefined ? undefined : evalPath(ctx, node.right, sf, env, depth + 1);
		return left === undefined || right === undefined ? undefined : left + right;
	}
	if (ts.isIdentifier(node)) {
		if (env.has(node.text)) {
			const bound = env.get(node.text);
			return bound ? evalPath(ctx, bound, sf, new Map(), depth + 1) : undefined;
		}
		const literal = literalString(ctx, node);
		if (literal !== undefined) return literal;
		return isParameter(ctx, node) ? ':' + node.text : undefined;
	}
	if (ts.isCallExpression(node)) return evalCallPath(ctx, node, sf, env, depth);
	return undefined;
}

export function pathOf(ctx: HubRealCtx, node: ts.Node | undefined, where: string): string {
	const path = literalString(ctx, node);
	if (path !== undefined && PATH_RE.test(path)) return path;
	const evaluated = node ? evalPath(ctx, node, node.getSourceFile(), new Map(), 0) : undefined;
	if (evaluated === undefined || !PATH_RE.test(evaluated))
		hubRealTypesFail(`unprovable path at ${where}`);
	return evaluated;
}
