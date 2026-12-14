// @harness-uid u_kbxxckrthb
import { UnsupportedFieldUsage } from './uiFieldRefusal';
import { checkFieldHelpers } from './factoryUiFieldHelpers';
import ts from 'typescript';

const unsupported = new Set([
	ts.SyntaxKind.AsExpression,
	ts.SyntaxKind.TypeAssertionExpression,
	ts.SyntaxKind.NonNullExpression,
	ts.SyntaxKind.FunctionExpression,
	ts.SyntaxKind.NewExpression,
	ts.SyntaxKind.AnyKeyword,
	ts.SyntaxKind.UnknownKeyword,
	ts.SyntaxKind.ImportKeyword,
	ts.SyntaxKind.InKeyword
]);
function guardSyntax(node: ts.Node) {
	if (unsupported.has(node.kind)) throw new UnsupportedFieldUsage();
	if (ts.isFunctionDeclaration(node) && !ts.isSourceFile(node.parent))
		throw new UnsupportedFieldUsage();

	if (
		ts.isPropertyAccessExpression(node) &&
		['constructor', 'prototype', '__proto__'].includes(node.name.text)
	)
		throw new UnsupportedFieldUsage();
	ts.forEachChild(node, guardSyntax);
}

const identifier = /^[A-Za-z_$][\w$]{0,79}$/;
function propertyName(n: ts.ElementAccessExpression, checker: ts.TypeChecker) {
	const key = checker.getTypeAtLocation(n.argumentExpression);
	if (key.isStringLiteral()) return key.value;
	if (!key.isUnion()) return undefined;
	const object = checker.getNonNullableType(checker.getTypeAtLocation(n.expression));
	const missing = key.types.filter((t) => t.isStringLiteral() && !object.getProperty(t.value));
	return missing.length === 1 && missing[0].isStringLiteral() ? missing[0].value : undefined;
}

function accessName(n: ts.Node, checker: ts.TypeChecker) {
	if (!ts.isPropertyAccessExpression(n) && !ts.isElementAccessExpression(n)) return undefined;
	const key = ts.isPropertyAccessExpression(n) ? n.name.text : propertyName(n, checker);
	if (!key || !identifier.test(key)) return undefined;
	return ts.isIdentifier(n.expression) && identifier.test(n.expression.text)
		? n.expression.text + '.' + key
		: key;
}
// Extract only the offending identifier. Never use raw diagnostic text, expressions or import paths.
function safeField(file: ts.SourceFile, diagnostic: ts.Diagnostic, checker: ts.TypeChecker) {
	if (![2339, 2551, 7053].includes(diagnostic.code)) return undefined;
	const position = diagnostic.start ?? -1;
	function locate(n: ts.Node): string | undefined {
		if (position < n.getStart(file) || position >= n.end) return undefined;
		return ts.forEachChild(n, locate) ?? accessName(n, checker);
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
	if (!diagnostics.length) {
		checkFieldHelpers(file, program.getTypeChecker());
		return [];
	}
	const names = new Set<string>();
	for (const d of diagnostics) {
		const field = safeField(file, d, program.getTypeChecker());
		if (field) names.add(field);
	}
	if (!names.size) throw new UnsupportedFieldUsage();
	return [...names].slice(0, 12);
}
