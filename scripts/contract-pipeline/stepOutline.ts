// @harness-uid u_h2cj5iwl23
import ts from 'typescript';

const elided = '{ … }';
const exported = (node: ts.Node) =>
	ts.canHaveModifiers(node) &&
	(ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
const hidden = (node: ts.Node) =>
	ts.canHaveModifiers(node) &&
	(ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.PrivateKeyword);

/** The text of a declaration up to its body; whole when it has none. */
function withoutBody(node: ts.Node, file: ts.SourceFile): string {
	const body = (node as { body?: ts.Node }).body;
	const text = node.getText(file);
	if (!body || !ts.isBlock(body)) return text;
	return text.slice(0, body.getStart(file) - node.getStart(file)) + elided;
}

function classOutline(node: ts.ClassDeclaration, file: ts.SourceFile): string {
	const head = node.getText(file).slice(0, node.members.pos - node.getStart(file));
	const members = node.members
		.filter((member) => !hidden(member) && !(member.name && ts.isPrivateIdentifier(member.name)))
		.map((member) => '\t' + withoutBody(member, file));
	return [head.trimEnd(), ...members, '}'].join('\n');
}

/** A value is kept whole when short; a function value loses its body and a long value its text. */
function variableOutline(node: ts.VariableStatement, file: ts.SourceFile): string {
	const text = node.getText(file);
	const value = node.declarationList.declarations[0]?.initializer;
	if (!value) return text;
	const start = value.getStart(file) - node.getStart(file);
	if (ts.isArrowFunction(value) || ts.isFunctionExpression(value))
		return text.slice(0, start) + withoutBody(value, file);
	return text.length <= 600 ? text : text.slice(0, start) + '…';
}

function statementOutline(node: ts.Statement, file: ts.SourceFile): string | undefined {
	if (ts.isExportDeclaration(node) || ts.isExportAssignment(node)) return node.getText(file);
	if (!exported(node)) return undefined;
	if (ts.isClassDeclaration(node)) return classOutline(node, file);
	if (ts.isVariableStatement(node)) return variableOutline(node, file);
	return withoutBody(node, file);
}

/** The types a component declares and the statement that reads its props. */
function componentOutline(file: ts.SourceFile): string[] {
	return file.statements
		.filter(
			(node) =>
				ts.isInterfaceDeclaration(node) ||
				ts.isTypeAliasDeclaration(node) ||
				(ts.isVariableStatement(node) && node.getText(file).includes('$props('))
		)
		.map((node) => node.getText(file));
}

/**
 * What a file offers to its importers, without the code behind it: the exported types whole and
 * the exported functions, classes and values as signatures; for a component, its props. Nothing
 * when the file exports nothing readable this way.
 */
export function exportedOutline(name: string, text: string): string | undefined {
	const component = name.endsWith('.svelte');
	const source = component ? (/<script[^>]*>([\s\S]*?)<\/script>/.exec(text)?.[1] ?? '') : text;
	const file = ts.createSourceFile('outline.ts', source, ts.ScriptTarget.Latest, true);
	const parts = component
		? componentOutline(file)
		: file.statements.flatMap((node) => statementOutline(node, file) ?? []);
	return parts.length ? parts.join('\n') : undefined;
}
