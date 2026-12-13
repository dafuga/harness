import ts from 'typescript';
import { hubRealTypesFail } from './factoryHubRealType';
import type { HubHttpMethod } from './factoryHubRealTypes.types';
import type { HubRealCtx } from './factoryHubRealCalls';

export function unwrapPromise(ctx: HubRealCtx, type: ts.Type): ts.Type {
	const ref = type as ts.TypeReference;
	if (type.symbol?.name === 'Promise' && ref.typeArguments?.length === 1)
		return ref.typeArguments[0];
	void ctx;
	return type;
}

const METHODS: readonly HubHttpMethod[] = ['DELETE', 'GET', 'POST', 'PUT'];

function isJsonCast(node: ts.AsExpression): boolean {
	let expr: ts.Node = node.expression;
	while (
		ts.isAwaitExpression(expr) ||
		ts.isAsExpression(expr) ||
		ts.isParenthesizedExpression(expr)
	)
		expr = expr.expression;
	return (
		ts.isCallExpression(expr) &&
		ts.isPropertyAccessExpression(expr.expression) &&
		expr.expression.name.text === 'json'
	);
}

function childrenOutsideNestedFn(node: ts.Node, out: ts.Node[]): void {
	for (const child of node.getChildren()) {
		if (child !== node && ts.isFunctionLike(child)) continue;
		out.push(child);
		childrenOutsideNestedFn(child, out);
	}
}

function fnNodes(fn: ts.Node | undefined): ts.Node[] {
	if (!fn) return [];
	const out: ts.Node[] = [];
	childrenOutsideNestedFn(fn, out);
	return [fn, ...out];
}

function castTypes(ctx: HubRealCtx, fn: ts.Node | undefined): ts.Type[] {
	return fnNodes(fn)
		.filter((n): n is ts.AsExpression => ts.isAsExpression(n) && isJsonCast(n))
		.map((n) => ctx.checker.getTypeFromTypeNode(n.type));
}

function callTypesOfReturn(
	ctx: HubRealCtx,
	expr: ts.ObjectLiteralExpression,
	seen: Map<string, ts.Type>
): void {
	for (const prop of expr.properties) {
		if (!ts.isPropertyAssignment(prop) || !ts.isCallExpression(prop.initializer)) continue;
		const type = ctx.checker.getTypeAtLocation(prop.initializer);
		if (type.aliasSymbol ?? type.symbol) seen.set(ctx.checker.typeToString(type), type);
	}
}

function returnCallTypes(ctx: HubRealCtx, fn: ts.Node | undefined): ts.Type[] {
	const seen = new Map<string, ts.Type>();
	for (const n of fnNodes(fn)) {
		if (!ts.isReturnStatement(n) || !n.expression) continue;
		if (ts.isObjectLiteralExpression(n.expression)) callTypesOfReturn(ctx, n.expression, seen);
	}
	if (seen.size > 1) hubRealTypesFail('ambiguous fetch response from return object calls');
	return [...seen.values()];
}

function fnReturnType(ctx: HubRealCtx, fn: ts.Node | undefined): ts.Type | undefined {
	if (!fn || !ts.isFunctionLike(fn)) return undefined;
	const sig = ctx.checker.getSignatureFromDeclaration(fn);
	return sig ? unwrapPromise(ctx, sig.getReturnType()) : undefined;
}

export function fetchResponse(ctx: HubRealCtx, fn: ts.Node | undefined): ts.Type {
	const casts = castTypes(ctx, fn);
	if (casts.length > 1) hubRealTypesFail('ambiguous fetch response casts');
	if (casts.length === 1) return casts[0];
	const calls = returnCallTypes(ctx, fn);
	if (calls.length === 1) return calls[0];
	const ret = fnReturnType(ctx, fn);
	if (ret) return ret;
	return hubRealTypesFail('unprovable fetch response');
}

export function fetchMethod(init: ts.Node | undefined, where: string): HubHttpMethod {
	if (!init) return 'GET';
	if (!ts.isObjectLiteralExpression(init)) hubRealTypesFail(`unprovable fetch init at ${where}`);
	for (const prop of init.properties) {
		if (!ts.isPropertyAssignment(prop) || prop.name.getText() !== 'method') continue;
		if (!ts.isStringLiteral(prop.initializer))
			hubRealTypesFail(`unprovable fetch method at ${where}`);
		const method = prop.initializer.text.toUpperCase();
		if (!METHODS.includes(method as HubHttpMethod))
			hubRealTypesFail(`unsupported fetch method ${method} at ${where}`);
		return method as HubHttpMethod;
	}
	return 'GET';
}

function isStringifyPayload(call: ts.Expression): boolean {
	if (!ts.isCallExpression(call)) return false;
	if (!ts.isPropertyAccessExpression(call.expression)) return false;
	if (call.expression.name.text !== 'stringify') return false;
	const arg = call.arguments[0];
	return ts.isIdentifier(arg) && arg.text === 'payload';
}

export function checkFetchBody(init: ts.Node | undefined, where: string): void {
	if (!init || !ts.isObjectLiteralExpression(init)) return;
	for (const prop of init.properties) {
		if (!ts.isPropertyAssignment(prop) || prop.name.getText() !== 'body') continue;
		if (!isStringifyPayload(prop.initializer))
			hubRealTypesFail(`unprovable fetch body at ${where}`);
	}
}

export function isFetchCall(ctx: HubRealCtx, node: ts.CallExpression): boolean {
	if (!ts.isIdentifier(node.expression)) return false;
	if (node.expression.text === 'fetch') return true;
	const decl = ctx.checker.getSymbolAtLocation(node.expression)?.declarations?.[0];
	return !!decl && ts.isParameter(decl) && decl.type?.getText() === 'typeof fetch';
}
