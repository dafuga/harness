import ts from 'typescript';

function unsupported(): never {
	throw new Error('Unverified or ambiguous component type');
}

function names(binding: ts.BindingName): string[] {
	if (ts.isIdentifier(binding)) return [binding.text];
	return binding.elements.flatMap((e) => (ts.isBindingElement(e) ? names(e.name) : []));
}

function imports(clause: ts.ImportClause) {
	const list = clause.namedBindings;
	const entries = list && ts.isNamedImports(list) ? list.elements.map((e) => e.name.text) : [];
	if (list && ts.isNamespaceImport(list)) entries.push(list.name.text);
	if (clause.name) entries.push(clause.name.text);
	return entries;
}

function declaredNames(s: ts.Statement) {
	if (ts.isImportDeclaration(s)) return s.importClause ? imports(s.importClause) : [];
	if (ts.isVariableStatement(s))
		return s.declarationList.declarations.flatMap((d) => names(d.name));
	if ('name' in s && s.name && ts.isIdentifier(s.name as ts.Node))
		return [(s.name as ts.Identifier).text];
	return [];
}

// Index only instance-level declarations. Imported symbols must be checked
// separately against the exact type-only bindings in the pinned component.
export function propAliases(file: ts.SourceFile) {
	const bindings = new Map<string, ts.Statement | null>();
	let budget = 1024;
	for (const statement of file.statements) {
		for (const name of declaredNames(statement))
			bindings.set(name, bindings.has(name) ? null : statement);
	}
	const used = new Set<string>();
	const locals = new Set<string>();
	function resolve(key: string): ts.TypeNode | undefined {
		const node = bindings.get(key);
		if (!node || --budget < 0) unsupported();
		if (ts.isImportDeclaration(node)) {
			used.add(key);
			return undefined;
		}
		locals.add(key);
		if (ts.isTypeAliasDeclaration(node) && !node.typeParameters) return node.type;
		if (ts.isInterfaceDeclaration(node) && !node.typeParameters && !node.heritageClauses)
			return ts.factory.createTypeLiteralNode(node.members);
		return unsupported();
	}
	const visiting = new Set<string>();
	function expand(key: string, visit: (node: ts.TypeNode) => string) {
		if (visiting.has(key) || visiting.size >= 16) unsupported();
		const type = resolve(key);
		if (!type) return key;
		visiting.add(key);
		const text = visit(type);
		visiting.delete(key);
		return text;
	}
	return { resolve, expand, used, locals };
}
