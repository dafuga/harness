// @harness-uid u_f2bj7bwsen
import ts from 'typescript';
// A direct template event may select a literal in a local typed $state union.
// Never authorize writes to a prop, a member, or inside a general helper.
export function stateEvent(fn: ts.ArrowFunction, checker: ts.TypeChecker) {
	if (
		fn.parameters.length ||
		!ts.isParenthesizedExpression(fn.parent) ||
		!ts.isExpressionStatement(fn.parent.parent)
	)
		return false;
	const expr = assignment(fn.body);
	if (!expr) return false;
	const { left, right, operatorToken } = expr;
	if (
		!ts.isIdentifier(left) ||
		operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
		!ts.isStringLiteral(right)
	)
		return false;
	const decl = checker.getSymbolAtLocation(left)?.valueDeclaration;
	return isState(decl);
}
function assignment(body: ts.ConciseBody) {
	if (ts.isBlock(body)) {
		if (body.statements.length !== 1 || !ts.isExpressionStatement(body.statements[0]))
			return undefined;
		body = body.statements[0].expression;
	}
	if (ts.isParenthesizedExpression(body)) body = body.expression;
	return ts.isBinaryExpression(body) ? body : undefined;
}
function isState(decl: ts.Declaration | undefined) {
	if (!decl || !ts.isVariableDeclaration(decl)) return false;
	const init = decl.initializer;
	if (!init || !ts.isParenthesizedExpression(init)) return false;
	const call = init.expression;
	return (
		ts.isCallExpression(call) &&
		ts.isIdentifier(call.expression) &&
		call.expression.text === '$state' &&
		call.typeArguments?.length === 1
	);
}

// Permit a named equivalent of () => state = "literal" only when every use
// is such a direct template callback. The virtual program already typechecked.
function directCall(node: ts.Node) {
	const call = node.parent;
	if (
		!ts.isCallExpression(call) ||
		call.expression !== node ||
		call.arguments.length !== 1 ||
		!ts.isStringLiteral(call.arguments[0])
	)
		return false;
	const fn = call.parent;
	return (
		ts.isArrowFunction(fn) &&
		!fn.parameters.length &&
		fn.body === call &&
		ts.isParenthesizedExpression(fn.parent) &&
		ts.isExpressionStatement(fn.parent.parent)
	);
}
function literalParameter(p: ts.ParameterDeclaration) {
	return (
		ts.isIdentifier(p.name) &&
		!p.initializer &&
		!p.dotDotDotToken &&
		p.type &&
		ts.isUnionTypeNode(p.type) &&
		p.type.types.every((t) => ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal))
	);
}
function writesState(body: ts.Block, p: ts.ParameterDeclaration, checker: ts.TypeChecker) {
	const expr = assignment(body);
	return (
		expr?.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
		ts.isIdentifier(expr.left) &&
		ts.isIdentifier(expr.right) &&
		checker.getSymbolAtLocation(expr.right)?.valueDeclaration === p &&
		isState(checker.getSymbolAtLocation(expr.left)?.valueDeclaration)
	);
}
export function stateSetter(fn: ts.FunctionDeclaration, checker: ts.TypeChecker) {
	if (
		!fn.name ||
		!fn.body ||
		fn.parameters.length !== 1 ||
		fn.modifiers ||
		fn.asteriskToken ||
		fn.typeParameters ||
		fn.type
	)
		return false;
	if (!literalParameter(fn.parameters[0]) || !writesState(fn.body, fn.parameters[0], checker))
		return false;
	return onlyEventCalls(fn.name, checker);
}
function onlyEventCalls(name: ts.Identifier, checker: ts.TypeChecker) {
	const symbol = checker.getSymbolAtLocation(name);
	let used = false;
	function valid(n: ts.Node): boolean {
		if (ts.isIdentifier(n) && n !== name && n.text === name.text) {
			if (checker.getSymbolAtLocation(n) !== symbol || !directCall(n)) return false;
			used = true;
		}
		return !ts.forEachChild(n, (child) => !valid(child) || undefined);
	}
	return valid(name.getSourceFile()) && used;
}
