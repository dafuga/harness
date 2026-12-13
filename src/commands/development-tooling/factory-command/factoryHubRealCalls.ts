import ts from 'typescript';
import { hubRealTypesFail, hubTypeCtx, projectHubType } from './factoryHubRealType';
import {
	checkFetchBody,
	fetchMethod,
	fetchResponse,
	isFetchCall,
	unwrapPromise
} from './factoryHubRealFetch';
import type { HubEndpointProjection, HubTypeProjection } from './factoryHubRealTypes.types';

export interface HubRealCtx {
	root: string;
	checker: ts.TypeChecker;
	program: ts.Program;
	posts: Map<string, ts.ObjectLiteralExpression[]>;
}

function rel(root: string, abs: string): string {
	return abs
		.slice(root.length + 1)
		.split('\\')
		.join('/');
}

const PATH_RE = /^\/[A-Za-z0-9\-._~%]+(?:\/[A-Za-z0-9\-._~%]+)*$/;
export function literalString(ctx: HubRealCtx, node: ts.Node | undefined): string | undefined {
	if (!node) return undefined;
	if (ts.isStringLiteral(node)) return node.text;
	const type = ctx.checker.getTypeAtLocation(node);
	if ((type.flags & ts.TypeFlags.StringLiteral) === 0) return undefined;
	const value = (type as ts.StringLiteralType).value;
	return typeof value === 'string' ? value : undefined;
}

export function pathOf(ctx: HubRealCtx, node: ts.Node | undefined, where: string): string {
	const path = literalString(ctx, node);
	if (path === undefined || !PATH_RE.test(path)) hubRealTypesFail(`unprovable path at ${where}`);
	return path;
}

export function project(ctx: HubRealCtx, type: ts.Type): HubTypeProjection {
	return projectHubType(hubTypeCtx(ctx, type));
}

function responseOf(ctx: HubRealCtx, node: ts.CallExpression): ts.Type {
	if (node.typeArguments?.[0]) return ctx.checker.getTypeFromTypeNode(node.typeArguments[0]);
	return unwrapPromise(ctx, ctx.checker.getTypeAtLocation(node));
}

function browserApi(ctx: HubRealCtx, node: ts.CallExpression): boolean {
	if (!ts.isPropertyAccessExpression(node.expression)) return false;
	const receiver = ctx.checker.getTypeAtLocation(node.expression.expression);
	return receiver.symbol?.name === 'BrowserApi';
}

function postVariant(
	ctx: HubRealCtx,
	node: ts.ObjectLiteralExpression,
	file: string
): HubTypeProjection {
	const fields = node.properties.map((prop) => {
		if (ts.isShorthandPropertyAssignment(prop)) {
			const symbol = ctx.checker.getSymbolAtLocation(prop.name);
			const type = symbol ? ctx.checker.getTypeOfSymbolAtLocation(symbol, prop) : undefined;
			if (!type) hubRealTypesFail(`unprovable POST payload field in ${file}`);
			return {
				name: prop.name.text,
				optional: false,
				typeText: ctx.checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation)
			};
		}
		if (!ts.isPropertyAssignment(prop))
			hubRealTypesFail(`unprovable POST payload field in ${file}`);
		if (!ts.isIdentifier(prop.name) && !ts.isStringLiteral(prop.name))
			hubRealTypesFail(`unprovable POST payload field in ${file}`);
		const name = prop.name.text;
		const type = ctx.checker.getTypeAtLocation(prop.initializer);
		return {
			name,
			optional: false,
			typeText: ctx.checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation)
		};
	});
	const action = fields.find((f) => f.name === 'action')?.typeText.replaceAll('"', '');
	const name = action && !action.includes(' ') && !action.includes('|') ? action : 'object';
	return {
		name,
		qualifiedName: name,
		declarationFile: file,
		kind: 'object-literal',
		text: '{ ' + fields.map((f) => f.name + ': ' + f.typeText).join('; ') + ' }',
		fields
	};
}

function postUnion(ctx: HubRealCtx, file: string, where: string): HubTypeProjection {
	const sites = ctx.posts.get(file) ?? [];
	if (!sites.length) hubRealTypesFail(`unprovable POST payload at ${where}`);
	const variants = sites.map((site) => postVariant(ctx, site, file));
	return {
		name: 'union',
		qualifiedName: 'union',
		declarationFile: '',
		kind: 'union',
		text: variants.map((v) => v.text).join(' | '),
		fields: [],
		variants
	};
}

export function endpointOf(
	ctx: HubRealCtx,
	node: ts.CallExpression,
	sf: ts.SourceFile,
	fn: ts.Node | undefined
) {
	const where = rel(ctx.root, sf.fileName);
	const expr = node.expression;
	if (!ts.isPropertyAccessExpression(expr) && !isFetchCall(ctx, node)) return undefined;
	if (ts.isPropertyAccessExpression(expr)) {
		const name = expr.name.text;
		if (name !== 'get' && name !== 'send') return undefined;
		if (!browserApi(ctx, node)) {
			const literal = literalString(ctx, node.arguments[0]);
			if (literal?.startsWith('/')) hubRealTypesFail(`ambiguous client call at ${where}`);
			return undefined;
		}
		return browserEndpoint(ctx, node, where, name);
	}
	const method = fetchMethod(node.arguments[1], where);
	const path = pathOf(ctx, node.arguments[0], where);
	const request =
		method === 'GET'
			? null
			: (checkFetchBody(node.arguments[1], where), postUnion(ctx, where, where));
	return {
		path,
		method,
		request,
		query: null,
		response: project(ctx, fetchResponse(ctx, fn)),
		where
	};
}

export function browserEndpoint(
	ctx: HubRealCtx,
	node: ts.CallExpression,
	where: string,
	name: 'get' | 'send'
) {
	if (name === 'get') {
		const path = pathOf(ctx, node.arguments[0], where);
		const response = responseOf(ctx, node);
		return {
			path,
			method: 'GET' as const,
			request: null,
			query: node.arguments[1]
				? project(ctx, ctx.checker.getTypeAtLocation(node.arguments[1]))
				: null,
			response: project(ctx, response),
			where
		};
	}
	const raw = literalString(ctx, node.arguments[0])?.toUpperCase();
	if (raw !== 'POST' && raw !== 'DELETE') hubRealTypesFail(`unprovable send method at ${where}`);
	const path = pathOf(ctx, node.arguments[1], where);
	const response = responseOf(ctx, node);
	return {
		path,
		method: raw,
		request: node.arguments[2]
			? project(ctx, ctx.checker.getTypeAtLocation(node.arguments[2]))
			: null,
		query: null,
		response: project(ctx, response),
		where
	};
}

export function collectPosts(ctx: HubRealCtx, sf: ts.SourceFile): void {
	const text = sf.text;
	if (!/\bfunction\s+post\s*\(/.test(text) && !/\bconst\s+post\s*=/.test(text)) return;
	const sites: ts.ObjectLiteralExpression[] = [];
	const visit = (node: ts.Node): void => {
		if (
			ts.isCallExpression(node) &&
			ts.isIdentifier(node.expression) &&
			node.expression.text === 'post' &&
			node.arguments[0] &&
			ts.isObjectLiteralExpression(node.arguments[0])
		)
			sites.push(node.arguments[0]);
		node.forEachChild(visit);
	};
	visit(sf);
	if (sites.length) ctx.posts.set(rel(ctx.root, sf.fileName), sites);
}

export function walk(ctx: HubRealCtx, sf: ts.SourceFile, found: HubEndpointProjection[]): void {
	const visit = (node: ts.Node, fn: ts.Node | undefined): void => {
		const inner = ts.isFunctionLike(node) ? node : fn;
		if (ts.isCallExpression(node)) {
			const hit = endpointOf(ctx, node, sf, inner);
			if (hit) found.push(hit as unknown as HubEndpointProjection);
		}
		node.forEachChild((c) => visit(c, inner));
	};
	visit(sf, undefined);
}
