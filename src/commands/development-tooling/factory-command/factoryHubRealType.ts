import { relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import type { HubFieldProjection, HubTypeProjection } from './factoryHubRealTypes.types';

export const HUB_REAL_TYPES_CODE = 'HUB_REAL_TYPES_UNRESOLVED';
const MAX_DEPTH = 3;

export function hubRealTypesFail(reason: string): never {
	throw Object.assign(new Error(`Hub real types unresolved: ${reason}`), {
		code: HUB_REAL_TYPES_CODE
	});
}

interface ProjectCtx {
	checker: ts.TypeChecker;
	root: string;
	type: ts.Type;
	depth: number;
	stack: readonly string[];
}

function relFile(root: string, fileName: string): string {
	if (fileName.includes(`${sep}node_modules${sep}`)) return '';
	const rel = relative(root, resolve(fileName)).split(sep).join('/');
	return rel.startsWith('../') || rel === '..' ? '' : rel;
}

function declFile(ctx: ProjectCtx, symbol: ts.Symbol | undefined): string {
	const decl = symbol?.declarations?.[0];
	return decl ? relFile(ctx.root, decl.getSourceFile().fileName) : '';
}

function text(ctx: ProjectCtx, type: ts.Type): string {
	return ctx.checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation);
}

function isBad(type: ts.Type): boolean {
	const bad = ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.TypeParameter;
	return (
		(type.flags & bad) !== 0 ||
		(type as unknown as { intrinsicName?: string }).intrinsicName === 'errorType'
	);
}

const PRIMITIVE_NAMES: readonly (readonly [ts.TypeFlags, string])[] = [
	[ts.TypeFlags.String, 'string'],
	[ts.TypeFlags.Number, 'number'],
	[ts.TypeFlags.Boolean, 'boolean'],
	[ts.TypeFlags.Null, 'null'],
	[ts.TypeFlags.Undefined, 'undefined'],
	[ts.TypeFlags.Void, 'void']
];

function nameOf(ctx: ProjectCtx, type: ts.Type): string {
	const element = arrayElement(ctx, type);
	if (element) return nameOf(ctx, element) + '[]';
	const symbol = type.aliasSymbol ?? type.symbol;
	const name = symbol?.name;
	if (name && !name.startsWith('__')) return name;
	return PRIMITIVE_NAMES.find(([flag]) => (type.flags & flag) !== 0)?.[1] ?? text(ctx, type);
}

const KIND_FLAGS: readonly (readonly [ts.TypeFlags, HubTypeProjection['kind']])[] = [
	[ts.TypeFlags.Union, 'union'],
	[ts.TypeFlags.Intersection, 'intersection'],
	[ts.TypeFlags.StringLiteral, 'literal'],
	[ts.TypeFlags.NumberLiteral, 'literal'],
	[ts.TypeFlags.BooleanLiteral, 'literal'],
	[ts.TypeFlags.String, 'primitive'],
	[ts.TypeFlags.Number, 'primitive'],
	[ts.TypeFlags.Boolean, 'primitive'],
	[ts.TypeFlags.Null, 'literal'],
	[ts.TypeFlags.Undefined, 'literal'],
	[ts.TypeFlags.Void, 'primitive']
];

function objectKind(ctx: ProjectCtx, type: ts.Type): HubTypeProjection['kind'] {
	const symbol = type.aliasSymbol ?? type.symbol;
	const decl = symbol?.declarations?.[0];
	if (decl && ts.isInterfaceDeclaration(decl)) return 'interface';
	if (type.aliasSymbol || (decl && ts.isTypeAliasDeclaration(decl))) return 'type-alias';
	if (type.flags & ts.TypeFlags.Object) return 'object-literal';
	return hubRealTypesFail(`unsupported type ${text(ctx, type)}`);
}

function kindOf(ctx: ProjectCtx, type: ts.Type): HubTypeProjection['kind'] {
	const flagged = KIND_FLAGS.find(([flag]) => (type.flags & flag) !== 0)?.[1];
	if (flagged) return flagged;
	if (arrayElement(ctx, type)) return 'array';
	return objectKind(ctx, type);
}

function arrayElement(ctx: ProjectCtx, type: ts.Type): ts.Type | undefined {
	if (ctx.checker.isArrayType(type)) return (type as ts.TypeReference).typeArguments?.[0];
	if (ctx.checker.isTupleType(type)) return undefined;
	const ref = type as ts.TypeReference;
	const target = type.symbol?.name;
	if (ref.typeArguments?.length === 1 && (target === 'Array' || target === 'ReadonlyArray'))
		return ref.typeArguments[0];
	return undefined;
}

function optionalOf(ctx: ProjectCtx, symbol: ts.Symbol, type: ts.Type): boolean {
	const question = symbol.declarations?.some(
		(d) => (d as ts.PropertySignature).questionToken !== undefined
	);
	if (question) return true;
	const members = type.isUnion() ? type.types : [type];
	return members.some((m) => (m.flags & ts.TypeFlags.Undefined) !== 0);
}

function repoNamed(ctx: ProjectCtx, type: ts.Type): boolean {
	const symbol = type.aliasSymbol ?? type.symbol;
	return !!symbol && !!declFile(ctx, symbol);
}

function nested(ctx: ProjectCtx, type: ts.Type): HubTypeProjection | undefined {
	if (ctx.depth >= MAX_DEPTH || isBad(type)) return undefined;
	const name = nameOf(ctx, type);
	if (ctx.stack.includes(name)) return undefined;
	const element = arrayElement(ctx, type);
	const expandable =
		(type.flags & (ts.TypeFlags.Union | ts.TypeFlags.Intersection)) !== 0 ||
		(element ? repoNamed(ctx, element) : repoNamed(ctx, type));
	if (!expandable) return undefined;
	return projectHubType({ ...ctx, type, depth: ctx.depth + 1, stack: [...ctx.stack, name] });
}

function fieldType(ctx: ProjectCtx, symbol: ts.Symbol): ts.Type {
	const decl = symbol.declarations?.[0];
	if (decl && ts.isPropertySignature(decl) && decl.type)
		return ctx.checker.getTypeFromTypeNode(decl.type);
	if (decl) return ctx.checker.getTypeOfSymbolAtLocation(symbol, decl);
	return ctx.checker.getDeclaredTypeOfSymbol(symbol);
}

function fieldOf(ctx: ProjectCtx, symbol: ts.Symbol): HubFieldProjection | undefined {
	if (symbol.flags & ts.SymbolFlags.Method) return undefined;
	const type = fieldType(ctx, symbol);
	if (isBad(type)) hubRealTypesFail(`field ${symbol.name} has unresolved type ${text(ctx, type)}`);
	const field: HubFieldProjection = {
		name: symbol.name,
		optional: optionalOf(ctx, symbol, type),
		typeText: text(ctx, type)
	};
	const file = declFile(ctx, type.aliasSymbol ?? type.symbol);
	if (file) field.declarationFile = file;
	const inner = nested(ctx, type);
	if (inner) field.type = inner;
	if (type.symbol || type.aliasSymbol || arrayElement(ctx, type))
		field.typeName = nameOf(ctx, type);
	return field;
}

function fieldsOf(ctx: ProjectCtx, type: ts.Type): HubFieldProjection[] {
	if (type.flags & (ts.TypeFlags.String | ts.TypeFlags.Number | ts.TypeFlags.Boolean)) return [];
	return ctx.checker.getPropertiesOfType(type).flatMap((symbol) => {
		const field = fieldOf(ctx, symbol);
		return field ? [field] : [];
	});
}

/** Project one checker type deterministically. Unresolved types fail closed. */
export function projectHubType(ctx: ProjectCtx): HubTypeProjection {
	const { checker, type } = ctx;
	if (isBad(type)) hubRealTypesFail(`unresolved type ${text(ctx, type)}`);
	const kind = kindOf(ctx, type);
	const name = nameOf(ctx, type);
	const file = declFile(ctx, type.aliasSymbol ?? type.symbol);
	const base: HubTypeProjection = {
		name,
		qualifiedName: file ? `${file}#${name}` : name,
		declarationFile: file,
		kind,
		text: text(ctx, type),
		fields: []
	};
	if (kind === 'union') {
		const parts = (type as ts.UnionType).types;
		if (!parts?.length) hubRealTypesFail(`empty union ${base.text}`);
		base.variants = parts.map((part) =>
			projectHubType({ ...ctx, type: part, depth: ctx.depth + 1 })
		);
		return base;
	}
	if (kind === 'array') {
		const element = arrayElement(ctx, type);
		if (!element || isBad(element)) hubRealTypesFail(`unresolved array element ${base.text}`);
		base.variants = [projectHubType({ ...ctx, type: element, depth: ctx.depth + 1 })];
		return base;
	}
	base.fields = fieldsOf(ctx, type);
	void checker;
	return base;
}

export function hubTypeCtx(
	base: Pick<ProjectCtx, 'checker' | 'root'>,
	type: ts.Type,
	depth = 0,
	stack: readonly string[] = []
): ProjectCtx {
	return { checker: base.checker, root: base.root, type, depth, stack };
}
