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

const PATH_RE = /^\/[A-Za-z0-9\-._~%]+(?:\/(?:[A-Za-z0-9\-._~%]+|:[A-Za-z][A-Za-z0-9_-]*))*$/;
export function literalString(ctx: HubRealCtx, node: ts.Node | undefined): string | undefined {
	if (!node) return undefined;
	if (ts.isStringLiteral(node)) return node.text;
	const type = ctx.checker.getTypeAtLocation(node);
	if ((type.flags & ts.TypeFlags.StringLiteral) === 0) return undefined;
	const value = (type as ts.StringLiteralType).value;
	return typeof value === 'string' ? value : undefined;
}

type PathEnv = Map<string, ts.Node | undefined>;

function isParameter(ctx: HubRealCtx, node: ts.Identifier): boolean {
	const symbol = ctx.checker.getSymbolAtLocation(node);
	return !!symbol?.declarations?.some((d) => ts.isParameter(d));
}

type PathHelper = ts.FunctionDeclaration | ts.ArrowFunction;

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
	return decl.body.statements.length === 1 && returns.length === 1
		? returns[0]?.expression
		: undefined;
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

// Statically evaluates a client path expression from actual code: literal
// text, const literals, template spans, encodeURIComponent(param) segments
// (:param), parameter spans (:param) and same-file function/const-arrow
// helper calls whose single return is such an expression. Anything else
// stays unprovable (undefined).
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
		return browserEndpoint(ctx, node, where, name, fn);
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

function aliasDeclaration(ctx: HubRealCtx, node: ts.Node): ts.TypeAliasDeclaration | undefined {
	if (!ts.isTypeReferenceNode(node)) return undefined;
	let symbol = ctx.checker.getSymbolAtLocation(node.typeName);
	if (!symbol) return undefined;
	if (symbol.flags & ts.SymbolFlags.Alias) symbol = ctx.checker.getAliasedSymbol(symbol);
	return symbol.declarations?.find((d): d is ts.TypeAliasDeclaration =>
		ts.isTypeAliasDeclaration(d)
	);
}

function conditionalBranch(decl: ts.TypeAliasDeclaration, literal: string): ts.Node | undefined {
	const param = decl.typeParameters?.[0];
	if (!param || !ts.isIdentifier(param.name)) return undefined;
	let node: ts.Node = decl.type;
	while (ts.isConditionalTypeNode(node)) {
		const checkName = ts.isIdentifier(node.checkType)
			? node.checkType.text
			: ts.isTypeReferenceNode(node.checkType)
				? node.checkType.typeName.getText()
				: '';
		if (checkName !== param.name.text) return undefined;
		if (!ts.isLiteralTypeNode(node.extendsType) || !ts.isStringLiteral(node.extendsType.literal))
			return undefined;
		if (node.extendsType.literal.text === literal) return node.trueType;
		node = node.falseType;
	}
	return node;
}

function expandGenericResponse(
	ctx: HubRealCtx,
	node: ts.TypeNode,
	literals: string[]
): Array<{ literal: string; type: ts.Type }> | undefined {
	const isArray = ts.isArrayTypeNode(node);
	const element = isArray ? node.elementType : node;
	const decl = aliasDeclaration(ctx, element);
	if (!decl) return undefined;
	const createArray = (
		ctx.checker as { createArrayType?: (t: ts.Type) => ts.Type }
	).createArrayType?.bind(ctx.checker);
	if (isArray && !createArray) return undefined;
	const out: Array<{ literal: string; type: ts.Type }> = [];
	for (const literal of literals) {
		const branch = conditionalBranch(decl, literal);
		if (!branch || !ts.isTypeNode(branch)) return undefined;
		const concrete = ctx.checker.getTypeFromTypeNode(branch);
		out.push({ literal, type: isArray && createArray ? createArray(concrete) : concrete });
	}
	return out.length === literals.length ? out : undefined;
}

function genericSegmentLiterals(
	ctx: HubRealCtx,
	fn: ts.Node | undefined,
	segment: string
): string[] | undefined {
	if (!fn || !segment.startsWith(':')) return undefined;
	const param = (fn as ts.FunctionLikeDeclaration).parameters?.find(
		(p) => ts.isIdentifier(p.name) && p.name.text === segment.slice(1)
	);
	if (!param) return undefined;
	const type = ctx.checker.getTypeAtLocation(param);
	if (!(type.flags & ts.TypeFlags.TypeParameter)) return undefined;
	const constraint = ctx.checker.getBaseConstraintOfType(type);
	const literals = (constraint?.isUnion() ? constraint.types : [])
		.map((t) => (t as ts.LiteralType).value as unknown as string)
		.filter((v): v is string => typeof v === 'string');
	return literals.length ? literals : undefined;
}

export function browserEndpoint(
	ctx: HubRealCtx,
	node: ts.CallExpression,
	where: string,
	name: 'get' | 'send',
	fn?: ts.Node
) {
	if (name === 'get') {
		const path = pathOf(ctx, node.arguments[0], where);
		const query = node.arguments[1]
			? project(ctx, ctx.checker.getTypeAtLocation(node.arguments[1]))
			: null;
		const typeNode = node.typeArguments?.[0];
		const segment = path
			.split('/')
			.find(
				(s) => s.startsWith(':') && s.length > 1 && genericSegmentLiterals(ctx, fn, s) !== undefined
			);
		const literals = typeNode ? genericSegmentLiterals(ctx, fn, segment ?? '') : undefined;
		const expanded =
			typeNode && literals ? expandGenericResponse(ctx, typeNode, literals) : undefined;
		if (expanded) {
			return expanded.map(({ literal, type }) => ({
				path: path.replace(':' + segment?.slice(1), literal),
				method: 'GET' as const,
				request: null,
				query,
				response: project(ctx, type),
				where
			}));
		}
		const response = responseOf(ctx, node);
		return {
			path,
			method: 'GET' as const,
			request: null,
			query,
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
			if (Array.isArray(hit)) found.push(...(hit as unknown as HubEndpointProjection[]));
			else if (hit) found.push(hit as unknown as HubEndpointProjection);
		}
		node.forEachChild((c) => visit(c, inner));
	};
	visit(sf, undefined);
}
