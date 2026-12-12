import ts from 'typescript';
import { uiTypeMembers } from './factoryUiProps';
import { typeBindings } from './factoryUiTypePaths';

function invalid(): never {
	throw new Error('Invalid pinned type declaration');
}

function usedNames(props: { type: string }[]) {
	// These strings are normalized signatures from uiProps, never arbitrary source.
	const used = new Set<string>();
	for (const { type } of props) {
		for (const match of type.matchAll(/(?:^|: )([A-Za-z_$][\w$]*)/g)) {
			if (!['string', 'number', 'boolean'].includes(match[1])) used.add(match[1]);
		}
	}
	if (used.size > 64) invalid();
	return used;
}

function declaration(file: ts.SourceFile, key: string, external: boolean) {
	const matches = file.statements.filter(
		(s) => (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) && s.name.text === key
	);
	if (matches.length > 1) invalid();
	const node = matches[0];
	if (!node || !(ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)))
		return undefined;
	if (external && !ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
		return undefined;
	if (node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) return undefined;
	return node;
}

function literalValues(node: ts.UnionTypeNode) {
	if (node.types.length > 64) invalid();
	const values: string[] = [];
	for (const item of node.types) {
		if (!ts.isLiteralTypeNode(item) || !ts.isStringLiteral(item.literal)) return undefined;
		const value = item.literal.text;
		if (!/^[a-zA-Z0-9_][a-zA-Z0-9_. -]{0,79}$/.test(value) || values.includes(value)) invalid();
		values.push(value);
	}
	return values;
}

function objectShape(name: string, nodes: ts.NodeArray<ts.TypeElement>) {
	const fields = uiTypeMembers(nodes, 0);
	if (!fields.length) return undefined;
	return { name, fields };
}

function shape(file: ts.SourceFile, name: string, imported?: string) {
	const node = declaration(file, imported ?? name, imported !== undefined);
	if (!node || node.typeParameters) return undefined;
	if (ts.isInterfaceDeclaration(node)) {
		if (node.heritageClauses) return undefined;
		return objectShape(name, node.members);
	}
	if (ts.isTypeLiteralNode(node.type)) return objectShape(name, node.type.members);
	if (!ts.isUnionTypeNode(node.type)) return undefined;
	const values = literalValues(node.type);
	return values ? { name, values } : undefined;
}

export function uiDeclaration(source: string) {
	if (source.length > 262144) invalid();
	const file = ts.createSourceFile(
		'types.ts',
		source,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TS
	);
	const { parseDiagnostics } = file as ts.SourceFile & {
		parseDiagnostics: readonly ts.Diagnostic[];
	};
	if (parseDiagnostics.length) invalid();
	return file;
}

function importedFacts(
	imports: ReturnType<typeof typeBindings>,
	load: (file: string) => ts.SourceFile | undefined
) {
	const typeImports = [];
	const typeShapes = [];
	for (const [name, binding] of imports) {
		const { path: local, ...specifier } = binding;
		const source = local ? load(local) : undefined;
		if (local && !source) continue;
		typeImports.push(specifier);
		if (!source) continue;
		const found = shape(source, name, binding.imported ?? name);
		if (found) typeShapes.push(found);
	}
	return { typeImports, typeShapes };
}

export function uiTypeFacts(
	path: string,
	file: ts.SourceFile | undefined,
	props: { type: string }[],
	load: (file: string) => ts.SourceFile | undefined
) {
	if (!file) return {};
	const used = usedNames(props);
	const imports = typeBindings(path, file, used);
	const { typeImports, typeShapes } = importedFacts(imports, load);
	for (const name of used) {
		if (imports.has(name)) continue;
		const found = shape(file, name);
		if (found) typeShapes.push(found);
	}
	return {
		...(typeImports.length ? { typeImports } : {}),
		...(typeShapes.length ? { typeShapes } : {})
	};
}
