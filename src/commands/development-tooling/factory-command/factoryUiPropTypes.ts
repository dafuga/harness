import ts from 'typescript';
export type UiTypeResolver = (specifier: string, fromPath: string) => ts.SourceFile | undefined;
export type Scope = {
	file: ts.SourceFile;
	path: string;
	resolve?: UiTypeResolver;
	expanding: Set<string>;
};
type Declaration = ts.InterfaceDeclaration | ts.TypeAliasDeclaration;
export type PropFields = { name: string; type: string; optional: boolean }[];
export function unsupported(detail?: string): never {
	throw new Error(
		detail
			? `Unsupported or ambiguous Svelte prop contract: ${detail}`
			: 'Unsupported or ambiguous Svelte prop contract'
	);
}
export function identifier(node: ts.Node, scope?: Scope): string {
	if (!ts.isIdentifier(node) || !/^[A-Za-z_$][\w$]{0,79}$/.test(node.text)) {
		const raw = scope ? node.getText(scope.file).slice(0, 80) : String(node.kind);
		unsupported(`${scope?.path ?? 'unknown'}: invalid identifier "${raw}"`);
	}
	return node.text;
}
function literal(node: ts.Node, scope: Scope): string {
	if (ts.isStringLiteral(node)) return JSON.stringify(node.text);
	if (ts.isNumericLiteral(node)) return String(Number(node.text));
	if (node.kind === ts.SyntaxKind.TrueKeyword) return 'true';
	if (node.kind === ts.SyntaxKind.FalseKeyword) return 'false';
	if (node.kind === ts.SyntaxKind.NullKeyword) return 'null';
	if (
		ts.isPrefixUnaryExpression(node) &&
		node.operator === ts.SyntaxKind.MinusToken &&
		ts.isNumericLiteral(node.operand)
	)
		return '-' + String(Number(node.operand.text));
	return unsupported(`${scope.path}: unsupported literal type "${node.getText(scope.file).slice(0, 80)}"`);
}
function functionType(
	params: readonly ts.ParameterDeclaration[],
	ret: ts.TypeNode | undefined,
	scope: Scope,
	depth: number
) {
	if (!ret) unsupported(`${scope.path}: function type is missing return type`);
	const parts = params.map((param) => {
		if (!ts.isIdentifier(param.name) || !param.type) {
			unsupported(`${scope.path}: function parameter "${param.getText(scope.file).slice(0, 80)}" needs an identifier and type`);
		}
		const core = signature(param.type, scope, depth + 1);
		return (param.dotDotDotToken ? '...' : '') + core + (param.questionToken ? '?' : '');
	});
	return '(' + parts.join(', ') + ') => ' + signature(ret, scope, depth + 1);
}
const keywords = new Map<ts.SyntaxKind, string>([
	[ts.SyntaxKind.StringKeyword, 'string'],
	[ts.SyntaxKind.NumberKeyword, 'number'],
	[ts.SyntaxKind.BooleanKeyword, 'boolean'],
	[ts.SyntaxKind.UndefinedKeyword, 'undefined'],
	[ts.SyntaxKind.VoidKeyword, 'void'],
	[ts.SyntaxKind.UnknownKeyword, 'unknown'],
	[ts.SyntaxKind.NeverKeyword, 'never']
]);
function keyword(node: ts.TypeNode, scope: Scope): string {
	return keywords.get(node.kind) ?? unsupported(`${scope.path}: unsupported type "${node.getText(scope.file).slice(0, 80)}"`);
}
function joined(types: readonly ts.TypeNode[], scope: Scope, depth: number, sep: string) {
	return [...new Set(types.map((part) => signature(part, scope, depth)))].sort().join(sep);
}
function literalString(fs: PropFields) {
	return '{ ' + fs.map((f) => f.name + (f.optional ? '?' : '') + ': ' + f.type).join('; ') + ' }';
}
function entityName(node: ts.EntityName): string {
	return ts.isQualifiedName(node)
		? entityName(node.left) + '.' + identifier(node.right)
		: identifier(node);
}
function composed(node: ts.TypeNode, scope: Scope, depth: number): string | undefined {
	if (ts.isTypeReferenceNode(node)) {
		const key = entityName(node.typeName);
		if (node.typeArguments) {
			if (!node.typeArguments.length) unsupported(`${scope.path}: empty type arguments on "${key}"`);
			const args = node.typeArguments.map((arg) => signature(arg, scope, depth + 1)).join(', ');
			return `${key}<${args}>`;
		}
		return depth < 5 ? (expandNamed(key, scope, depth) ?? key) : key;
	}
	if (ts.isTupleTypeNode(node)) {
		const els = node.elements.map((el) =>
			ts.isNamedTupleMember(el)
				? `${el.name.text}${el.questionToken ? '?' : ''}: ${signature(el.type, scope, depth + 1)}`
				: signature(el, scope, depth + 1)
		);
		return `[${els.join(', ')}]`;
	}
	if (ts.isTypeQueryNode(node)) return 'typeof ' + entityName(node.exprName);
	if (ts.isIndexedAccessTypeNode(node))
		return `${signature(node.objectType, scope, depth + 1)}[${signature(node.indexType, scope, depth + 1)}]`;
	if (ts.isTypeOperatorNode(node) && node.operator === ts.SyntaxKind.ReadonlyKeyword)
		return 'readonly ' + signature(node.type, scope, depth + 1);
	if (ts.isTypeLiteralNode(node)) return literalString(members(node.members, scope, depth + 1));
	if (ts.isUnionTypeNode(node)) return joined(node.types, scope, depth + 1, ' | ');
	if (ts.isIntersectionTypeNode(node)) return joined(node.types, scope, depth + 1, ' & ');
	if (ts.isLiteralTypeNode(node)) return literal(node.literal, scope);
	return undefined;
}
export function signature(node: ts.TypeNode, scope: Scope, depth = 0): string {
	if (depth > 12) unsupported(`${scope.path}: type nesting exceeded depth 12 (${node.getText(scope.file).slice(0, 80)})`);
	if (ts.isArrayTypeNode(node)) return signature(node.elementType, scope, depth + 1) + '[]';
	if (ts.isParenthesizedTypeNode(node)) return signature(node.type, scope, depth + 1);
	if (ts.isFunctionTypeNode(node)) return functionType(node.parameters, node.type, scope, depth);
	return composed(node, scope, depth) ?? keyword(node, scope);
}
function members(nodes: ts.NodeArray<ts.TypeElement>, scope: Scope, depth: number) {
	const seen = new Set<string>();
	if (nodes.length > 64) unsupported();
	return nodes.map((n) => {
		if (!ts.isPropertySignature(n) && !ts.isMethodSignature(n)) unsupported();
		const key = identifier(n.name);
		if (seen.has(key)) unsupported();
		seen.add(key);
		if (ts.isMethodSignature(n)) {
			const type = functionType(n.parameters, n.type, scope, depth);
			return { name: key, type, optional: !!n.questionToken };
		}
		if (!n.type) unsupported(`${scope.path} prop "${key}" has no type annotation`);
		try {
			return { name: key, type: signature(n.type, scope, depth), optional: !!n.questionToken };
		} catch (err) {
			const msg = err instanceof Error ? err.message : '';
			if (msg.includes(`prop "${key}"`)) throw err;
			const compName = (scope.path.split('/').pop() ?? scope.path).replace(/\.svelte$/i, '');
			const rawType = n.type.getText(scope.file).replace(/\s+/g, ' ').trim().slice(0, 100);
			unsupported(
				`${scope.path} prop "${key}": ${rawType} is not allowed; declare concrete field types (no any/unknown) or import ${compName}Props from './${compName}.types'`
			);
		}
	});
}
function declarations(file: ts.SourceFile, key: string) {
	return file.statements.filter(
		(s): s is Declaration =>
			(ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) && s.name.text === key
	);
}
type Link = { exported?: string; from: string };
function namedLinks(
	elements: readonly ts.ExportSpecifier[] | readonly ts.ImportSpecifier[],
	key: string,
	from: string
) {
	const out: Link[] = [];
	for (const e of elements)
		if (e.name.text === key) out.push({ exported: e.propertyName?.text ?? e.name.text, from });
	return out;
}
function importLink(file: ts.SourceFile, key: string) {
	const found: Link[] = [];
	for (const s of file.statements) {
		if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier)) continue;
		const clause = s.importClause;
		if (!clause) continue;
		if (clause.name?.text === key) found.push({ from: s.moduleSpecifier.text });
		const bindings = clause.namedBindings;
		if (bindings && ts.isNamedImports(bindings))
			found.push(...namedLinks(bindings.elements, key, s.moduleSpecifier.text));
	}
	return found;
}
function exportLink(file: ts.SourceFile, key: string) {
	const found: Link[] = [];
	for (const s of file.statements) {
		if (!ts.isExportDeclaration(s) || !s.moduleSpecifier || !ts.isStringLiteral(s.moduleSpecifier))
			continue;
		if (!s.exportClause || !ts.isNamedExports(s.exportClause)) continue;
		found.push(...namedLinks(s.exportClause.elements, key, s.moduleSpecifier.text));
	}
	return found;
}
function link(file: ts.SourceFile, key: string) {
	const found = [...importLink(file, key), ...exportLink(file, key)];
	if (found.length > 1) unsupported();
	return found[0];
}
type Resolved = { file: ts.SourceFile; path: string; decl: Declaration };
function resolveNamed(
	from: { file: ts.SourceFile; path: string; resolve?: UiTypeResolver },
	key: string,
	seen: Set<string>
): Resolved | undefined {
	const local = declarations(from.file, key);
	const linked = link(from.file, key);
	if (local.length > 1 || (local.length && linked)) unsupported();
	if (local.length) return { file: from.file, path: from.path, decl: local[0] };
	if (!linked?.exported || !from.resolve) return undefined;
	const id = from.path + '#' + key;
	if (seen.has(id)) return undefined;
	const loaded = from.resolve(linked.from, from.path);
	return loaded
		? resolveNamed(
				{ file: loaded, path: loaded.fileName, resolve: from.resolve },
				linked.exported,
				new Set([...seen, id])
			)
		: undefined;
}
function checkDecl(decl: Declaration, scope: Scope) {
	if (decl.typeParameters || (ts.isInterfaceDeclaration(decl) && decl.heritageClauses))
		unsupported(`${scope.path}: generic or heritage declaration "${decl.name.text}"`);
}
function expandNamed(key: string, scope: Scope, depth: number): string | undefined {
	const resolved = resolveNamed(scope, key, new Set());
	if (!resolved) return undefined;
	checkDecl(resolved.decl, scope);
	const id = resolved.path + '#' + key;
	if (scope.expanding.has(id)) return key;
	const inner: Scope = { ...scope, file: resolved.file, path: resolved.path };
	scope.expanding.add(id);
	try {
		return ts.isInterfaceDeclaration(resolved.decl)
			? literalString(members(resolved.decl.members, inner, depth + 1))
			: signature(resolved.decl.type, inner, depth + 1);
	} finally {
		scope.expanding.delete(id);
	}
}
export function propFields(
	type: ts.TypeNode | undefined,
	scope: Scope,
	seen: Set<string>
): PropFields {
	if (!type) unsupported(`${scope.path}: $props() is missing a type annotation`);
	if (ts.isParenthesizedTypeNode(type)) return propFields(type.type, scope, seen);
	if (ts.isTypeLiteralNode(type)) return members(type.members, scope, 0);
	if (ts.isIntersectionTypeNode(type)) return intersectionFields(type, scope, seen);
	if (!ts.isTypeReferenceNode(type) || type.typeArguments) {
		unsupported(`${scope.path}: unsupported $props() type "${type.getText(scope.file).slice(0, 80)}"`);
	}
	return referenceFields(type, scope, seen);
}
function intersectionFields(
	type: ts.IntersectionTypeNode,
	scope: Scope,
	seen: Set<string>
): PropFields {
	const fields: PropFields = [];
	for (const part of type.types)
		for (const field of propFields(part, scope, seen)) {
			if (fields.some((f) => f.name === field.name)) {
				unsupported(`${scope.path}: duplicate prop "${field.name}" (${field.type}) in intersection`);
			}
			fields.push(field);
		}
	return fields;
}
function referenceFields(type: ts.TypeReferenceNode, scope: Scope, seen: Set<string>): PropFields {
	const key = identifier(type.typeName, scope);
	const resolved = resolveNamed(scope, key, new Set());
	if (!resolved) unsupported(`${scope.path}: unresolved props type "${key}"`);
	checkDecl(resolved.decl, scope);
	const id = resolved.path + '#' + key;
	if (seen.has(id)) unsupported(`${scope.path}: cyclic props type "${key}"`);
	const inner: Scope = { ...scope, file: resolved.file, path: resolved.path };
	return ts.isInterfaceDeclaration(resolved.decl)
		? members(resolved.decl.members, inner, 0)
		: propFields(resolved.decl.type, inner, new Set([...seen, id]));
}
