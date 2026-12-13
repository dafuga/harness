import ts from 'typescript';
// A direct template event may select a literal in a local typed $state union
// or toggle a local boolean $state(false|true) (optionally notifying a zero-arg callback).
// Never authorize writes to a prop, a member, or inside a general helper.
export function stateEvent(fn: ts.ArrowFunction, checker: ts.TypeChecker) {
	if (
		fn.parameters.length ||
		!ts.isParenthesizedExpression(fn.parent) ||
		!ts.isExpressionStatement(fn.parent.parent)
	)
		return false;
	if (booleanToggleEvent(fn.body, checker)) return true;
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
function isBooleanToggleAssign(expr: ts.Expression, checker: ts.TypeChecker): boolean {
	if (ts.isParenthesizedExpression(expr)) expr = expr.expression;
	if (!ts.isBinaryExpression(expr) || expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return false;
	if (!ts.isIdentifier(expr.left)) return false;
	if (
		!ts.isPrefixUnaryExpression(expr.right) ||
		expr.right.operator !== ts.SyntaxKind.ExclamationToken ||
		!ts.isIdentifier(expr.right.operand) ||
		expr.right.operand.text !== expr.left.text
	)
		return false;
	const decl = checker.getSymbolAtLocation(expr.left)?.valueDeclaration;
	if (!decl || !ts.isVariableDeclaration(decl) || !decl.initializer || !ts.isParenthesizedExpression(decl.initializer))
		return false;
	const call = decl.initializer.expression;
	if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression) || call.expression.text !== '$state')
		return false;
	if (call.arguments.length !== 1) return false;
	const arg = call.arguments[0].kind;
	return arg === ts.SyntaxKind.FalseKeyword || arg === ts.SyntaxKind.TrueKeyword;
}
function isZeroArgCallbackCall(expr: ts.Expression): boolean {
	if (ts.isParenthesizedExpression(expr)) expr = expr.expression;
	return ts.isCallExpression(expr) && ts.isIdentifier(expr.expression) && expr.arguments.length === 0;
}
function booleanToggleEvent(body: ts.ConciseBody, checker: ts.TypeChecker): boolean {
	if (!ts.isBlock(body)) return isBooleanToggleAssign(body, checker);
	if (!body.statements.length || body.statements.length > 2) return false;
	let sawToggle = false;
	let sawCallback = false;
	for (const stmt of body.statements) {
		if (!ts.isExpressionStatement(stmt)) return false;
		if (!sawToggle && isBooleanToggleAssign(stmt.expression, checker)) sawToggle = true;
		else if (!sawCallback && isZeroArgCallbackCall(stmt.expression)) sawCallback = true;
		else return false;
	}
	return sawToggle;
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
