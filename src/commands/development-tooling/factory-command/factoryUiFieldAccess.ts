import ts from 'typescript';

const unsupported = new Set([
	ts.SyntaxKind.AsExpression,
	ts.SyntaxKind.TypeAssertionExpression,
	ts.SyntaxKind.NonNullExpression,
	ts.SyntaxKind.FunctionExpression,
	ts.SyntaxKind.NewExpression,
	ts.SyntaxKind.AnyKeyword,
	ts.SyntaxKind.UnknownKeyword,
	ts.SyntaxKind.ImportKeyword
]);
function guardSyntax(node: ts.Node) {
	if (unsupported.has(node.kind)) throw Error();
	if (ts.isFunctionDeclaration(node) && node.body) throw Error();
	if (ts.isArrowFunction(node) && node.parameters.some((p) => p.type)) throw Error();
	if (
		ts.isPropertyAccessExpression(node) &&
		['constructor', 'prototype', '__proto__'].includes(node.name.text)
	)
		throw Error();
	ts.forEachChild(node, guardSyntax);
}

function accessName(n: ts.Node) {
	if (!ts.isPropertyAccessExpression(n) && !ts.isElementAccessExpression(n)) return undefined;
	const key = ts.isPropertyAccessExpression(n) ? n.name : n.argumentExpression;
	if (!ts.isIdentifier(key) && !ts.isStringLiteral(key)) return undefined;
	const safe = /^[A-Za-z_$][\w$]{0,79}$/;
	if (!safe.test(key.text)) return undefined;
	return ts.isIdentifier(n.expression) && safe.test(n.expression.text)
		? n.expression.text + '.' + key.text
		: key.text;
}
function safeField(file: ts.SourceFile, diagnostic: ts.Diagnostic) {
	const position = diagnostic.start ?? -1;
	function locate(n: ts.Node): string | undefined {
		if (position < n.getStart(file) || position >= n.end) return undefined;
		return ts.forEachChild(n, locate) ?? accessName(n);
	}
	return locate(file);
}

/** A single in-memory file. Do not read the filesystem or use the project's compiler options. */
export function invalidFields(text: string) {
	if (text.length > 512000) throw Error();
	const name = 'fields.ts';
	const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true);
	guardSyntax(file);
	const host: ts.CompilerHost = {
		getSourceFile: (path) => (path === name ? file : undefined),
		getDefaultLibFileName: () => '',
		writeFile: () => {},
		getCurrentDirectory: () => '',
		getDirectories: () => [],
		getCanonicalFileName: (path) => path,
		useCaseSensitiveFileNames: () => true,
		getNewLine: () => '\n',
		fileExists: (path) => path === name,
		readFile: () => undefined
	};
	const options = {
		strict: true,
		noLib: true,
		noEmit: true,
		noResolve: true,
		types: [],
		target: ts.ScriptTarget.ESNext
	};
	const program = ts.createProgram([name], options, host);
	if (program.getSyntacticDiagnostics(file).length) throw Error();
	const diagnostics = program.getSemanticDiagnostics(file);
	if (!diagnostics.length) return [];
	const names = new Set<string>();
	for (const d of diagnostics) {
		const field = safeField(file, d);
		if (field) names.add(field);
	}
	if (!names.size) throw Error();
	return [...names].slice(0, 12);
}
