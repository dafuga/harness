// @harness-uid u_h2cj5iwl23
import ts from 'typescript';

type Operand = string | number | boolean | null;
type Exception = { readonly className: string; readonly message: string };
export type CaseEvidence = {
	readonly lane: 'node' | 'browser';
	readonly values: readonly Operand[];
	readonly throws: Exception | null;
};

const exact = new Set(['toBe', 'toEqual', 'toStrictEqual', 'toHaveLength', 'toHaveCount']);
const action = /^(click|dblclick|fill|press|check|uncheck|selectOption|tap|type|pointer|dragTo)$/;

export function verifyCaseOperands(source: string, name: string, evidence: CaseEvidence): void {
	const file = ts.createSourceFile('contract.test.ts', source, ts.ScriptTarget.Latest, true);
	const matching = file.statements.flatMap((statement) => {
		if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression))
			return [];
		const call = statement.expression;
		const [title, callback] = call.arguments;
		return /^(test|it)$/.test(call.expression.getText(file)) &&
			title &&
			ts.isStringLiteralLike(title) &&
			title.text === name &&
			callback
			? [callback]
			: [];
	});
	if (matching.length !== 1) throw new Error(name + ': expected exactly one named executable test');
	const seen = collectOperands(matching[0], file, evidence.throws);
	if (evidence.lane === 'browser' && !(seen.browserCase && seen.action))
		throw new Error(name + ': missing trusted browser action in browserCase');
	if (evidence.throws && !seen.thrown)
		throw new Error(name + ': missing exact thrown class and message via expectContractError');
	const missing = evidence.values.filter((value) => !seen.values.has(value));
	if (missing.length)
		throw new Error(name + ': missing exact assertion operands ' + JSON.stringify(missing));
}

function collectOperands(root: ts.Node, file: ts.SourceFile, exception: Exception | null) {
	const seen = { browserCase: false, action: false, thrown: false, values: new Set<Operand>() };
	function visit(node: ts.Node) {
		if (ts.isCallExpression(node)) {
			const target = node.expression;
			if (ts.isIdentifier(target)) {
				seen.browserCase ||= target.text === 'browserCase' && completesCall(node);
				const [call, className, message] = node.arguments;
				seen.thrown ||= Boolean(
					exception &&
					target.text === 'expectContractError' &&
					completesCall(node) &&
					call &&
					(ts.isArrowFunction(call) || ts.isFunctionExpression(call)) &&
					className?.getText(file).split('.').at(-1) === exception.className &&
					message &&
					literal(message) === exception.message
				);
			}
			if (ts.isPropertyAccessExpression(target)) {
				seen.action ||= action.test(target.name.text);
				if (exact.has(target.name.text) && /^expect\s*\(/.test(target.expression.getText(file))) {
					const expected = node.arguments[0];
					if (expected) gatherLiterals(expected, seen.values);
				}
			}
		}
		ts.forEachChild(node, visit);
	}
	visit(root);
	return seen;
}

function completesCall(node: ts.CallExpression): boolean {
	const parent = node.parent;
	return (
		ts.isAwaitExpression(parent) ||
		ts.isReturnStatement(parent) ||
		(ts.isArrowFunction(parent) && parent.body === node)
	);
}

function gatherLiterals(node: ts.Node, values: Set<Operand>) {
	const value = literal(node);
	if (value !== undefined) values.add(value);
	if (ts.isArrayLiteralExpression(node)) {
		for (const item of node.elements) gatherLiterals(item, values);
	}
	if (ts.isObjectLiteralExpression(node)) {
		for (const property of node.properties) {
			if (ts.isPropertyAssignment(property)) gatherLiterals(property.initializer, values);
		}
	}
}

function literal(node: ts.Node): Operand | undefined {
	if (ts.isStringLiteralLike(node)) return node.text;
	if (ts.isNumericLiteral(node)) return Number(node.text);
	if (
		ts.isPrefixUnaryExpression(node) &&
		node.operator === ts.SyntaxKind.MinusToken &&
		ts.isNumericLiteral(node.operand)
	)
		return -Number(node.operand.text);
	if (node.kind === ts.SyntaxKind.NullKeyword) return null;
	if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
	if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
}
