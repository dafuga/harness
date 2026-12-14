import ts from 'typescript';
import type { HubRealCtx } from './factoryHubRealCalls.types';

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

export function expandGenericResponse(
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

export function genericSegmentLiterals(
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
